import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

// Wallet evidence for unknown holds. The provider has no per-request usage lookup, but GET /v1/balance reports the
// account balance and the calling key's cumulative spend. Read before the first paid dispatch and again when the ledger
// is quiet, those figures bound what one process's own window can have cost. A hold is only ever lowered to that bound.
export const WALLET_POLICY=Object.freeze({settledAgeMs:120000,rejectedAgeMs:120000,abandonedAgeMs:600000,stableGapMs:15000,
  maxPrewaitMs:120000,maxReadingAgeMs:60000,toleranceMicro:1});

const BALANCE_URL='https://api.apinex.bond/v1/balance',MAX_BODY=4096;
const unavailable=()=>{throw Object.assign(new Error('The provider wallet reading is unavailable'),{code:'WALLET_UNAVAILABLE'});};
function microDollars(value) {
  if(typeof value!=='number'||!Number.isFinite(value)||value<0)unavailable();
  const scaled=value*1e6,whole=Math.round(scaled);
  if(!Number.isSafeInteger(whole)||whole>1e15||Math.abs(scaled-whole)>1e-3)unavailable();
  return whole;
}
/** One bounded GET of the account balance and the calling key's spend. Never stores, logs or returns the key or its raw id;
 * every failure (429 included) is the same WALLET_UNAVAILABLE with no response text, and it never opens a provider cooldown. */
export async function readWallet({apiKey,fetchImpl=fetch,signal,timeoutMs=20000,now=Date.now}={}) {
  let reading=null;
  try {
    if(typeof apiKey!=='string'||!apiKey.trim()||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>20000)unavailable();
    const combined=AbortSignal.any([AbortSignal.timeout(timeoutMs),...(signal?[signal]:[])]),readAt=now();
    const response=await fetchImpl(BALANCE_URL,{method:'GET',redirect:'error',signal:combined,headers:{Authorization:`Bearer ${apiKey}`}});
    if(response.status!==200||Number(response.headers?.get('content-length'))>MAX_BODY){try{void Promise.resolve(response.body?.cancel()).catch(()=>{});}catch{}unavailable();}
    const reader=response.body?.getReader();if(!reader)unavailable();
    const chunks=[];let size=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BODY){void reader.cancel().catch(()=>{});unavailable();}chunks.push(value);}}
    finally{reader.releaseLock();}
    const data=JSON.parse(Buffer.concat(chunks).toString('utf8')),key=data?.api_key;
    if(!data||typeof data!=='object'||Array.isArray(data)||!key||typeof key!=='object'||Array.isArray(key)||typeof key.id!=='string'||key.id.length<1||key.id.length>200)unavailable();
    reading={keyRef:createHash('sha256').update(key.id).digest('hex').slice(0,16),keySpent:microDollars(key.spent_usd),keyReserved:microDollars(key.reserved_usd),
      balance:microDollars(data.balance_usd),reserved:microDollars(data.reserved_usd),readAt};
  }catch{reading=null;}
  if(!reading)unavailable();
  return reading;
}

const STICKY=new Set(['WALLET_SUSPENDED','KEY_CHANGED','COUNTER_RESET','CREDIT_DETECTED','LEDGER_BELOW_METER']);
/** One process's wallet window. It opens with a baseline reading stored as an event; only unknown holds of attempts
 * dispatched after that event can be lowered, and only by this session. Any doubt is a refusal and every hold stays.
 * The session uses the store's clock, never holds a lease, and none of its methods ever throws. */
export async function openWalletWindow({store,read,wait=(ms,options)=>delay(ms,null,options),checkpoint=async()=>{}}={}) {
  const P=WALLET_POLICY,now=()=>store.now();
  const state={status:'ok',seq:null,keyRef:null,sticky:null,announced:false,reconciliations:0,loweredUsd:0,lastBoundUsd:null,refusedCodes:[]};
  try{
    const reading=await read({now}),recorded=store.recordWalletBaseline(reading);
    state.seq=recorded.seq;state.keyRef=reading.keyRef;if(recorded.suspended)state.status='suspended';
  }catch(error){
    state.status='unavailable';
    try{store.event(null,'fleet-wallet-baseline',{status:'unavailable',code:['WALLET_UNAVAILABLE','INVALID_WALLET_READING'].includes(error?.code)?error.code:'WALLET_BASELINE_FAILED'});}catch{}
  }
  const note=code=>{if(!state.refusedCodes.includes(code))state.refusedCodes.push(code);if(STICKY.has(code))state.sticky=code;};
  async function reconcile({reason='manual',notAfter=Infinity,signal}={}) {
    let didRead=false;
    const answer=(status,code,lowered=0)=>({status,code,lowered,read:didRead});
    // Refusals decided here, without a store transaction, leave the same audit event the store writes for its own.
    const refuse=code=>{note(code);try{store.event(null,'fleet-wallet-reconcile-refused',{code,reason,baselineSeq:state.seq,closing:[],figures:{}});}catch{}return answer('refused',code);};
    try{
      if(state.status==='unavailable')return answer('unavailable','WALLET_UNAVAILABLE');
      if(state.status==='suspended'||state.sticky){
        const code=state.sticky||'WALLET_SUSPENDED';
        if(!state.sticky&&!state.announced){state.announced=true;return refuse(code);}
        return answer('refused',code);
      }
      const window=store.walletWindow(state.seq);
      if(window.busy)return refuse('IN_FLIGHT');
      const holds=window.rows.filter(row=>row.state==='unknown'&&row.reserveUsd>0&&row.chargedUsd>0);
      if(!holds.length)return answer('nothing',null);
      const paid=window.rows.filter(row=>row.state==='settled'&&row.reportedUsd>0);
      if(!paid.length)return refuse('NO_POSITIVE_CONTROL');
      const target=hold=>hold.updated+(hold.class==='rejected'?P.rejectedAgeMs:P.abandonedAgeMs),reachable=holds.filter(hold=>target(hold)<=now()+P.maxPrewaitMs);
      if(!reachable.length)return refuse('NOT_YET_ELIGIBLE');
      const readyAt=Math.max(Math.min(...paid.map(row=>row.updated))+P.settledAgeMs,...reachable.map(target)),prewait=Math.max(0,readyAt-now());
      if(now()+prewait+P.stableGapMs>notAfter)return refuse('INSUFFICIENT_RUNTIME');
      if(prewait)await wait(prewait,{signal});
      const quiescentSeq=store.walletWindow(state.seq).maxSeq;
      let closing;didRead=true;
      try{const first=await read({now,signal});await wait(P.stableGapMs,{signal});closing=[first,await read({now,signal})];}
      catch{return refuse('WALLET_UNAVAILABLE');}
      const result=store.reconcileWalletWindow({baselineSeq:state.seq,closing,quiescentSeq,reason});
      if(result.status==='refused')note(result.code);
      if(result.status==='reconciled'){state.reconciliations++;state.loweredUsd+=result.loweredUsd;state.lastBoundUsd=result.boundUsd;}
      const outcome=answer(result.status,result.code||null,result.lowered||0);
      try{await checkpoint({phase:'wallet-reconciled',reason,status:outcome.status,code:outcome.code,lowered:outcome.lowered});}catch{}
      return outcome;
    }catch(error){return answer('error',typeof error?.code==='string'?error.code:'WALLET_RECONCILE_FAILED');}
  }
  function summary() {
    // Aggregates only: no balance, no key spend and no key reference leave the private ledger.
    let drift=null;
    if(state.status==='suspended'||state.sticky==='LEDGER_BELOW_METER')try{
      const last=store.events().filter(event=>event.kind==='fleet-wallet-drift'&&event.detail?.keyRef===state.keyRef).at(-1)?.detail;
      if(last)drift={driftUsd:last.driftMicro/1e6,inRun:last.inRun===true};
    }catch{}
    return {status:state.status==='ok'&&state.sticky?'stopped':state.status,reconciliations:state.reconciliations,loweredUsd:state.loweredUsd,
      lastBoundUsd:state.lastBoundUsd,refusedCodes:[...state.refusedCodes],drift};
  }
  return {reconcile,close:()=>reconcile({reason:'close'}),summary};
}
