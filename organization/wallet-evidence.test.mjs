import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {OrgStore} from './store.mjs';
import {WALLET_POLICY,readWallet,openWalletWindow} from './wallet-evidence.mjs';

const API_KEY='sk-test-wallet-key-not-real',RAW_ID='key_0123456789abcdef',KEY_REF=createHash('sha256').update(RAW_ID).digest('hex').slice(0,16);
const BUDGET={requestLimit:64,maxUsd:100,hourUsd:100,dayUsd:100,weekUsd:100,monthUsd:100};
const body=(extra={})=>({balance_usd:52.255332,reserved_usd:0,rpm:30,api_key:{id:RAW_ID,spent_usd:1.54169,reserved_usd:0},...extra});
const reply=(value,init={})=>new Response(typeof value==='string'?value:JSON.stringify(value),{status:200,headers:{'content-type':'application/json'},...init});
function setup(t){
  const root=mkdtempSync(join(tmpdir(),'roof-wallet-'));let now=1000000;
  const store=new OrgStore(join(root,'state'),{now:()=>now});store.setControl('running');
  t.after(()=>{try{store.close();}catch{}rmSync(root,{recursive:true,force:true});});
  return {root,store,clock:()=>now,advance:ms=>{now+=ms;}};
}
function attempt(store,id,usd,outcome){
  store.enqueue({id,workflowId:'wallet-flow',maxAttempts:2});const lease=store.claim('wallet-worker');
  const attemptId=store.reserve(id,'wallet-worker',lease.fence,{usd,...BUDGET});store.dispatch(attemptId,'wallet-worker',lease.fence);
  store.settle(attemptId,'wallet-worker',lease.fence,{reportedUsd:typeof outcome==='number'?outcome:null});
  store.finish(id,'wallet-worker',lease.fence,{status:typeof outcome==='number'?'complete':'failed'});
  if(outcome==='rejected')store.event(id,'gateway-rejection',{attemptId,model:'fixture',status:503,retryable:true});
  return attemptId;
}
// A fake provider wallet: figures change only through spend(); every read is counted and timed on the ledger clock.
function wallet(made,{key=1541690,balance=52255332}={}){
  const state={key,balance,keyReserved:0,reserved:0,keyRef:KEY_REF,reads:0,fail:false,waits:[],jitter:[]};
  return {state,spend:(micro,other=0)=>{state.key+=micro;state.balance-=micro+other;},
    read:async()=>{state.reads++;if(state.fail)throw Object.assign(new Error('Wallet reading is unavailable'),{code:'WALLET_UNAVAILABLE'});
      return {keyRef:state.keyRef,keySpent:state.key+(state.jitter.shift()||0),keyReserved:state.keyReserved,balance:state.balance,reserved:state.reserved,readAt:made.clock()};},
    wait:async ms=>{state.waits.push(ms);made.advance(ms);}};
}
const charged=(store,id)=>store.ledger().attempts.find(a=>a.id===id).charged_usd;
const refusedCodes=store=>store.events().filter(e=>e.kind==='fleet-wallet-reconcile-refused').map(e=>e.detail.code);

test('the wallet read is one bounded GET of the balance and returns whole micro-dollars with a hashed key reference',async()=>{
  const calls=[];const reading=await readWallet({apiKey:API_KEY,now:()=>777,fetchImpl:async(url,init)=>{calls.push({url,init});return reply(body());}});
  assert.equal(calls.length,1);assert.equal(calls[0].url,'https://api.apinex.bond/v1/balance');assert.equal(calls[0].init.method,'GET');assert.equal(calls[0].init.redirect,'error');
  assert.equal(calls[0].init.headers.Authorization,'Bearer '+API_KEY);assert.equal(calls[0].init.body,undefined);assert.ok(calls[0].init.signal instanceof AbortSignal);
  assert.deepEqual(reading,{keyRef:KEY_REF,keySpent:1541690,keyReserved:0,balance:52255332,reserved:0,readAt:777});assert.match(reading.keyRef,/^[a-f0-9]{16}$/);
  assert.doesNotMatch(JSON.stringify(reading),new RegExp(API_KEY+'|'+RAW_ID));
  assert.deepEqual(WALLET_POLICY,{settledAgeMs:120000,rejectedAgeMs:120000,abandonedAgeMs:600000,stableGapMs:15000,maxPrewaitMs:120000,maxReadingAgeMs:60000,toleranceMicro:1});
});
test('any doubtful wallet answer is refused as unavailable without leaking the key, the key id or response text',async()=>{
  const secret='response text with '+API_KEY+' and '+RAW_ID;
  const bad=[
    async()=>reply({error:secret},{status:500}),async()=>reply({error:secret},{status:429,headers:{'retry-after':'60'}}),async()=>reply(body(),{status:201}),
    async()=>reply('not json '+secret),async()=>reply(JSON.stringify([body()])),async()=>reply('null'),
    async()=>{throw new TypeError('redirect mode is set to error: '+secret);},
    async()=>reply(JSON.stringify({...body(),padding:'x'.repeat(4096)})),
    async()=>reply(JSON.stringify(body()),{headers:{'content-length':'5000'}}),
    async()=>reply({balance_usd:1,reserved_usd:0}),async()=>reply(body({api_key:{spent_usd:1,reserved_usd:0}})),async()=>reply(body({api_key:{id:'',spent_usd:1,reserved_usd:0}})),
    async()=>reply(body({api_key:{id:'k'.repeat(201),spent_usd:1,reserved_usd:0}})),async()=>reply(body({api_key:{id:7,spent_usd:1,reserved_usd:0}})),
    async()=>reply(body({balance_usd:-1})),async()=>reply(body({balance_usd:'52.25'})),async()=>reply(body({reserved_usd:null})),
    async()=>reply(body({api_key:{id:RAW_ID,spent_usd:-0.01,reserved_usd:0}})),async()=>reply(body({api_key:{id:RAW_ID,spent_usd:1,reserved_usd:'0'}})),
    async()=>reply('{"balance_usd":1e999,"reserved_usd":0,"api_key":{"id":"k","spent_usd":1,"reserved_usd":0}}'),
    async()=>reply(body({balance_usd:52.2553321})),async()=>reply(body({api_key:{id:RAW_ID,spent_usd:1.5416905,reserved_usd:0}})),async()=>reply(body({balance_usd:1e13})),
  ];
  for(const [index,fetchImpl] of bad.entries()){
    const error=await readWallet({apiKey:API_KEY,fetchImpl}).then(()=>null,e=>e);
    assert.ok(error,'case '+index+' must be refused');assert.equal(error.code,'WALLET_UNAVAILABLE','case '+index);
    assert.doesNotMatch(error.message+JSON.stringify(error)+String(error.stack),new RegExp(API_KEY+'|'+RAW_ID+'|response text'),'case '+index);assert.equal(error.cause,undefined);
  }
  for(const apiKey of [undefined,'',' ',7])await assert.rejects(readWallet({apiKey,fetchImpl:async()=>{throw new Error('must not be called');}}),{code:'WALLET_UNAVAILABLE'});
  const aborted=new AbortController();aborted.abort();
  await assert.rejects(readWallet({apiKey:API_KEY,signal:aborted.signal,fetchImpl:async(url,init)=>{init.signal.throwIfAborted();return reply(body());}}),{code:'WALLET_UNAVAILABLE'});
});

test('the session waits until the youngest reachable hold is old enough, then reads twice 15 s apart and lowers the hold',async t=>{
  const made=setup(t),{store,advance}=made,w=wallet(made),session=await openWalletWindow({store,read:w.read,wait:w.wait});
  assert.equal(w.state.reads,1);assert.equal(store.events().at(-1).kind,'fleet-wallet-baseline');assert.equal(store.events().at(-1).detail.status,'ok');
  attempt(store,'paid-ok',.05,.004);w.spend(4000);advance(200000);
  const hold=attempt(store,'paid-rejected',1.05,'rejected');advance(30000);
  const outcome=await session.reconcile({reason:'budget-refusal',notAfter:made.clock()+105000});
  assert.deepEqual(w.state.waits,[90000,15000]);assert.equal(w.state.reads,3);
  assert.deepEqual(outcome,{status:'reconciled',code:null,lowered:1,read:true});assert.equal(charged(store,hold),.000001);
  const audit=store.events('paid-rejected').find(e=>e.kind==='hold-reconciled').detail;
  assert.equal(audit.closing[1].readAt-audit.closing[0].readAt,15000);assert.equal(audit.closing[0].readAt-store.ledger().attempts.find(a=>a.id===hold).updated,120000);
  assert.deepEqual(session.summary(),{status:'ok',reconciliations:1,loweredUsd:1.05-.000001,lastBoundUsd:.000001,refusedCodes:[],drift:null});
  assert.doesNotMatch(JSON.stringify(session.summary()),/keyRef|keySpent|balance|52255|15416/);
  const seen=[],other=await openWalletWindow({store,read:w.read,wait:w.wait,checkpoint:async event=>{seen.push(event);}});
  attempt(store,'paid-ok-2',.05,.002);w.spend(2000);attempt(store,'paid-rejected-2',.2,'rejected');advance(300000);
  assert.equal((await other.close()).lowered,1);assert.deepEqual(seen,[{phase:'wallet-reconciled',reason:'close',status:'reconciled',code:null,lowered:1}]);
  assert.doesNotMatch(JSON.stringify(store.events()),new RegExp(API_KEY+'|'+RAW_ID));
});
test('no settled paid call, holds that are too young, or too little runtime: refused before any wallet read',async t=>{
  {const made=setup(t),{store,advance}=made,w=wallet(made),session=await openWalletWindow({store,read:w.read,wait:w.wait});
    const hold=attempt(store,'paid-rejected',.5,'rejected');advance(300000);
    assert.deepEqual(await session.reconcile({reason:'close'}),{status:'refused',code:'NO_POSITIVE_CONTROL',lowered:0,read:false});
    assert.equal(w.state.reads,1);assert.deepEqual(w.state.waits,[]);assert.equal(charged(store,hold),.5);assert.deepEqual(refusedCodes(store),['NO_POSITIVE_CONTROL']);}
  {const made=setup(t),{store,advance}=made,w=wallet(made),session=await openWalletWindow({store,read:w.read,wait:w.wait});
    attempt(store,'paid-ok',.05,.004);const hold=attempt(store,'paid-abandoned',.5,'abandoned');advance(479999);
    assert.deepEqual(await session.reconcile({reason:'close'}),{status:'refused',code:'NOT_YET_ELIGIBLE',lowered:0,read:false});
    assert.equal(w.state.reads,1);assert.deepEqual(w.state.waits,[]);assert.equal(charged(store,hold),.5);
    advance(1);w.spend(4000);const later=await session.reconcile({reason:'close'});
    assert.deepEqual(w.state.waits,[120000,15000],'eight minutes old: the remaining two minutes are waited');assert.equal(later.lowered,1);}
  {const made=setup(t),{store,advance}=made,w=wallet(made),session=await openWalletWindow({store,read:w.read,wait:w.wait});
    attempt(store,'paid-ok',.05,.004);const hold=attempt(store,'paid-rejected',.5,'rejected');advance(30000);
    assert.deepEqual(await session.reconcile({reason:'budget-refusal',notAfter:made.clock()+104999}),{status:'refused',code:'INSUFFICIENT_RUNTIME',lowered:0,read:false});
    assert.equal(w.state.reads,1);assert.deepEqual(w.state.waits,[]);assert.equal(charged(store,hold),.5);}
  {const made=setup(t),{store}=made,w=wallet(made),session=await openWalletWindow({store,read:w.read,wait:w.wait});
    attempt(store,'paid-ok',.05,.004);
    assert.deepEqual(await session.reconcile({reason:'close'}),{status:'nothing',code:null,lowered:0,read:false});
    store.enqueue({id:'in-flight',workflowId:'wallet-flow'});store.claim('other-worker');
    assert.deepEqual(await session.reconcile({reason:'close'}),{status:'refused',code:'IN_FLIGHT',lowered:0,read:false});assert.equal(w.state.reads,1);}
});
test('a failed baseline read is recorded, nothing is ever read or lowered afterwards and no session method throws',async t=>{
  const made=setup(t),{store,advance}=made,w=wallet(made);w.state.fail=true;
  const session=await openWalletWindow({store,read:w.read,wait:w.wait});
  assert.deepEqual(store.events().at(-1).detail,{status:'unavailable',code:'WALLET_UNAVAILABLE'});assert.equal(store.events().at(-1).kind,'fleet-wallet-baseline');
  w.state.fail=false;attempt(store,'paid-ok',.05,.004);const hold=attempt(store,'paid-rejected',.5,'rejected');advance(300000);
  assert.deepEqual(await session.reconcile({reason:'close'}),{status:'unavailable',code:'WALLET_UNAVAILABLE',lowered:0,read:false});
  assert.deepEqual(await session.close(),{status:'unavailable',code:'WALLET_UNAVAILABLE',lowered:0,read:false});
  assert.equal(w.state.reads,1);assert.equal(charged(store,hold),.5);assert.equal(session.summary().status,'unavailable');
  const broken=await openWalletWindow({store,read:async()=>({keyRef:'not-a-hash',keySpent:1.5}),wait:w.wait});
  assert.equal(broken.summary().status,'unavailable');assert.equal(store.events().at(-1).detail.code,'INVALID_WALLET_READING');
});
test('a closing read that fails is WALLET_UNAVAILABLE: no hold changes, and a later call may succeed',async t=>{
  const made=setup(t),{store,advance}=made,w=wallet(made),session=await openWalletWindow({store,read:w.read,wait:w.wait});
  attempt(store,'paid-ok',.05,.004);w.spend(4000);const hold=attempt(store,'paid-rejected',.5,'rejected');advance(300000);
  w.state.fail=true;
  assert.deepEqual(await session.reconcile({reason:'close'}),{status:'refused',code:'WALLET_UNAVAILABLE',lowered:0,read:true});assert.equal(charged(store,hold),.5);
  store.close();
  for(const call of [()=>session.reconcile({reason:'close'}),()=>session.close(),async()=>session.summary()])await assert.doesNotReject(call());
  assert.equal((await session.reconcile({reason:'close'})).lowered,0);
});
test('crash and restart: a new process opens a new window and never lowers the unknown holds of the earlier one',async t=>{
  const made=setup(t),{store,advance}=made,w=wallet(made);
  await openWalletWindow({store,read:w.read,wait:w.wait}); // this process dies before it reconciles
  attempt(store,'old-ok',.05,.004);w.spend(4000);const lost=attempt(store,'old-rejected',1.05,'rejected');advance(900000);
  const session=await openWalletWindow({store,read:w.read,wait:w.wait});
  assert.deepEqual(await session.reconcile({reason:'close'}),{status:'nothing',code:null,lowered:0,read:false});
  attempt(store,'new-ok',.05,.003);w.spend(3000);const mine=attempt(store,'new-rejected',.5,'rejected');advance(300000);
  assert.equal((await session.close()).lowered,1);
  assert.equal(charged(store,mine),.000001);assert.equal(charged(store,lost),1.05,'the crashed window keeps its full hold');
  assert.equal(store.events('old-rejected').some(e=>e.kind==='hold-reconciled'),false);
});
test('a top-up, a changed key, a reset counter or a meter above the ledger stops the session; instability or pending holds only delay it',async t=>{
  const sticky={
    CREDIT_DETECTED:w=>{w.state.balance+=5000000;},
    KEY_CHANGED:w=>{w.state.keyRef='ffffffffffffffff';},
    COUNTER_RESET:w=>{w.state.key=0;w.state.balance+=0;},
    LEDGER_BELOW_METER:w=>{w.spend(900000);},
  };
  for(const [code,disturb] of Object.entries(sticky)){
    const made=setup(t),{store,advance}=made,w=wallet(made),session=await openWalletWindow({store,read:w.read,wait:w.wait});
    attempt(store,'paid-ok',.05,.004);w.spend(4000);const hold=attempt(store,'paid-rejected',.5,'rejected');advance(300000);
    disturb(w);
    assert.deepEqual(await session.reconcile({reason:'budget-refusal'}),{status:'refused',code,lowered:0,read:true},code);
    const reads=w.state.reads;assert.equal(reads,3);
    w.state.keyRef=KEY_REF;advance(300000);
    assert.deepEqual(await session.reconcile({reason:'close'}),{status:'refused',code,lowered:0,read:false},code+' is sticky');
    assert.deepEqual(await session.close(),{status:'refused',code,lowered:0,read:false});
    assert.equal(w.state.reads,reads,'no further reads in this process after '+code);assert.equal(charged(store,hold),.5);
    assert.equal(session.summary().status,'stopped');assert.deepEqual(session.summary().refusedCodes,[code]);
    assert.deepEqual(session.summary().drift,code==='LEDGER_BELOW_METER'?{driftUsd:.4,inRun:true}:null);
    assert.deepEqual(refusedCodes(store),[code]);
  }
  for(const [code,disturb,settle] of [['PROVIDER_PENDING',w=>{w.state.reserved=1200;},w=>{w.state.reserved=0;}],['NOT_STABLE',w=>{w.state.jitter=[0,1];},()=>{}]]){
    const made=setup(t),{store,advance}=made,w=wallet(made),session=await openWalletWindow({store,read:w.read,wait:w.wait});
    attempt(store,'paid-ok',.05,.004);w.spend(4000);const hold=attempt(store,'paid-rejected',.5,'rejected');advance(300000);
    disturb(w);
    const first=await session.reconcile({reason:'budget-refusal'});
    assert.deepEqual(first,{status:'refused',code,lowered:0,read:true});assert.equal(charged(store,hold),.5);
    settle(w);advance(20000);
    const second=await session.reconcile({reason:'close'});
    assert.deepEqual(second,{status:'reconciled',code:null,lowered:1,read:true},code+' may succeed later');assert.equal(charged(store,hold),.000001);
    assert.deepEqual(session.summary().refusedCodes,[code]);assert.equal(session.summary().status,'ok');
  }
});
test('a baseline taken while the key is suspended by drift makes the session inert',async t=>{
  const made=setup(t),{store,advance}=made,w=wallet(made);
  store.event(null,'fleet-wallet-drift',{keyRef:KEY_REF,originSeq:1,dKeyMicro:500000,ledgerMicro:100000,driftMicro:400000,inRun:false});
  const session=await openWalletWindow({store,read:w.read,wait:w.wait});
  attempt(store,'paid-ok',.05,.004);w.spend(4000);const hold=attempt(store,'paid-rejected',.5,'rejected');advance(300000);
  assert.deepEqual(await session.close(),{status:'refused',code:'WALLET_SUSPENDED',lowered:0,read:false});assert.equal(w.state.reads,1);assert.equal(charged(store,hold),.5);
  assert.deepEqual(session.summary(),{status:'suspended',reconciliations:0,loweredUsd:0,lastBoundUsd:null,refusedCodes:['WALLET_SUSPENDED'],drift:{driftUsd:.4,inRun:false}});
});
test('the operator command records a drift review with its reason and changes no hold',async t=>{
  const {main}=await import('./cli.mjs');
  const made=setup(t),{store,root}=made;attempt(store,'paid-rejected',.5,'rejected');
  store.event(null,'fleet-wallet-drift',{keyRef:KEY_REF,originSeq:1,dKeyMicro:2,ledgerMicro:1,driftMicro:1,inRun:false});
  assert.equal(store.recordWalletBaseline({keyRef:KEY_REF,keySpent:1,keyReserved:0,balance:1,reserved:0,readAt:made.clock()}).suspended,true);
  const before=JSON.stringify(store.ledger().attempts),printed=[],log=console.log;console.log=value=>printed.push(value);
  try{
    await assert.rejects(main(['wallet-drift-reviewed','--state',join(root,'state')]),/--reason/);
    await main(['wallet-drift-reviewed','--state',join(root,'state'),'--reason','The key was used for one manual probe.']);
  }finally{console.log=log;}
  assert.deepEqual(JSON.parse(printed.at(-1)),{walletDriftReviewed:true});
  const review=store.events().at(-1);assert.equal(review.kind,'fleet-wallet-drift-reviewed');assert.equal(review.detail.evidence,'The key was used for one manual probe.');
  assert.equal(store.recordWalletBaseline({keyRef:KEY_REF,keySpent:1,keyReserved:0,balance:1,reserved:0,readAt:made.clock()}).suspended,false);
  assert.equal(JSON.stringify(store.ledger().attempts),before);
});
