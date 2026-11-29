import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {OrgStore} from './store.mjs';
import {DESIGN_CATALOG} from './design-catalog.mjs';
import {DESIGN_ASSIGNMENTS,runDesignFleet} from './design-fleet.mjs';
import {requestDesignConcept} from './design-provider.mjs';

function png(){
  const crc=bytes=>{let c=0xffffffff;for(const byte of bytes){c^=byte;for(let i=0;i<8;i++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;}return(c^0xffffffff)>>>0;};
  const chunk=(kind,data)=>{const type=Buffer.from(kind),length=Buffer.alloc(4),sum=Buffer.alloc(4);length.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([type,data])));return Buffer.concat([length,type,data,sum]);};
  const header=Buffer.alloc(13);header.writeUInt32BE(512,0);header.writeUInt32BE(512,4);header[8]=8;header[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.alloc(512*(512*3+1)))),chunk('IEND',Buffer.alloc(0))]);
}
const IMAGE=png(),SHA=createHash('sha256').update(IMAGE).digest('hex');
function fixture(t){const root=mkdtempSync(join(tmpdir(),'roof-design-fleet-')),store=new OrgStore(join(root,'state'));t.after(()=>{store.close();rmSync(root,{recursive:true,force:true});});return {root,store};}
function options(t,catalog=DESIGN_CATALOG,extra={}){
  const {root,store}=fixture(t);let calls=0;
  const base={store,catalog,evaluationHash:'a'.repeat(64),sourceRevision:'design-source',inputHash:'b'.repeat(64),outputDir:join(root,'output'),
    paidAllowed:true,apiKey:'test-key-not-real',minimumDispatchIntervalMs:0,
    catalogAudit:{ok:true,readyIds:catalog.map(m=>m.id),blocked:[],hash:'verified-design-catalog',checkedAt:new Date().toISOString(),unknownIds:[]},
    archiveRef:{repository:'owner/repo',runId:'123',runAttempt:'1',reportArtifactName:'roof-cloud-reports-123-1'},
    requestDesign:async(task,opts)=>{
      calls++;const entry=catalog.find(m=>m.id===opts.model),observedAt=Date.now(),expiresAt=observedAt+3600000,
        allowance=entry.billingTier==='free-allowance'?{reservedUnits:entry.allowanceTokens,remainingUnits:10000000,observedAt,expiresAt,periodKey:`apinex-allowance-v1:subscription:${expiresAt}`,unlimited:false}:null,
        id=await opts.reserve({usd:entry.reserveUsd,model:entry.id,...(allowance?{allowance}:{})});
      await opts.onDispatch(id);await opts.onUsage(id,{reportedUsd:entry.priceUsd});
      return {contributionKind:'design-concept',imageBytes:IMAGE,extension:'png',width:512,height:512,sha256:SHA,
        execution:{requestedModel:opts.model,returnedModel:null,identityStatus:'not-reported',reportedUsd:entry.priceUsd},
        artifactMetadata:{artifactKind:'raster-design-concept',requiresVisualReview:true,measurementUse:false}};
    },...extra};
  return {base,root,store,calls:()=>calls};
}
test('six verified model assignments have distinct useful concept duties and no real source data',()=>{
  assert.equal(DESIGN_ASSIGNMENTS.length,6);assert.equal(new Set(DESIGN_ASSIGNMENTS.map(a=>a.model)).size,6);
  assert.equal(new Set(DESIGN_ASSIGNMENTS.map(a=>a.task)).size,6);
  assert.deepEqual([...DESIGN_ASSIGNMENTS.map(a=>a.model)].sort(),[...DESIGN_CATALOG.map(m=>m.id)].sort());
});
test('all six image adapters dispatch with exact flat holds and retain actual PNGs plus review-pending gallery',async t=>{
  const {base,store,calls}=options(t);const result=await runDesignFleet(base);
  assert.equal(calls(),6);assert.equal(result.coverage.attempted,6);assert.equal(result.coverage.generated,6);assert.equal(result.coverage.complete,true);
  assert.equal(result.measurementUse,false);assert.equal(result.productionApproved,false);assert.equal(result.reviewStatus,'pending');
  for(const artifact of result.artifacts){assert.equal(artifact.sha256,SHA);assert.deepEqual(readFileSync(join(base.outputDir,artifact.path)),IMAGE);assert.equal(artifact.reviewStatus,'pending');assert.equal(artifact.measurementUse,false);}
  const html=readFileSync(join(base.outputDir,result.galleryPath),'utf8');assert.match(html,/review pending/);assert.equal((html.match(/<img /g)||[]).length,6);assert.doesNotMatch(html,/<script/i);
  const sun=store.ledger().attempts.find(a=>Math.abs(a.reserve_usd-.07)<1e-9);assert.ok(sun);assert.equal(sun.reported_usd,.065);
  assert.equal(store.events().filter(e=>e.kind==='design-image-cached').length,6);
});
test('same design evaluation reuses cached raster artifacts without new dispatch or charge',async t=>{
  const {base,store,calls}=options(t);const first=await runDesignFleet(base),charge=store.ledger().reportedUsd;
  const second=await runDesignFleet(base);assert.equal(calls(),6);assert.equal(second.coverage.generated,6);assert.ok(second.agents.every(a=>a.reused));
  assert.equal(first.workflowId,second.workflowId);assert.equal(store.ledger().reportedUsd,charge);
});
test('archived old image cache exposes its original artifact reference and never regenerates',async t=>{
  const {base,store,calls}=options(t,DESIGN_CATALOG.filter(m=>m.id==='nano-banana-2'));
  await runDesignFleet(base);unlinkSync(join(store.blobDirectory,SHA));
  const second=await runDesignFleet(base);assert.equal(calls(),1);assert.equal(second.coverage.archived,1);assert.equal(second.coverage.generated,0);
  assert.equal(second.agents[0].code,'ARTIFACT_ARCHIVED');assert.equal(second.agents[0].archivedArtifact.archiveRef.runId,'123');
});
test('explicit zero requests and zero runtime disable generation while retaining truthful assignment status',async t=>{
  const one=options(t);const zero=await runDesignFleet({...one.base,limits:{requestLimit:0}});assert.equal(one.calls(),0);assert.equal(zero.coverage.attempted,0);
  assert.ok(zero.agents.every(a=>a.code==='DESIGN_REQUEST_LIMIT'));
  const two=options(t);let auditCalls=0;const runtime=await runDesignFleet({...two.base,runtimeMs:0,catalogAudit:null,auditCatalog:async()=>{auditCalls++;}});
  assert.equal(two.calls(),0);assert.equal(auditCalls,0);assert.ok(runtime.agents.every(a=>a.code==='DESIGN_RUNTIME_LIMIT'));
});
test('failed or changed public catalog blocks only unverified image calls',async t=>{
  const all=options(t);const result=await runDesignFleet({...all.base,catalogAudit:{readyIds:['seedream-5'],blocked:DESIGN_CATALOG.filter(m=>m.id!=='seedream-5').map(m=>({id:m.id,code:'DESIGN_PRICE_INCREASED'})),hash:'fresh'}});
  assert.equal(all.calls(),1);assert.equal(result.coverage.generated,1);assert.equal(result.agents.filter(a=>a.code==='DESIGN_PRICE_INCREASED').length,5);
});
test('unknown flat-price charges remain reserved, same task never repeats and new evaluation may do bounded new work',async t=>{
  const one=options(t,DESIGN_CATALOG.filter(m=>m.id==='nano-banana-2'));let calls=0;
  const requestDesign=async(task,opts)=>{calls++;const id=await opts.reserve({usd:.03});await opts.onDispatch(id);await opts.onUsage(id,{reportedUsd:null});return {contributionKind:'design-concept',imageBytes:IMAGE,extension:'png',width:512,height:512,sha256:SHA,execution:{requestedModel:opts.model,returnedModel:null,identityStatus:'not-reported',reportedUsd:null}};};
  const first=await runDesignFleet({...one.base,requestDesign});assert.equal(first.agents[0].reportedUsd,null);assert.equal(one.store.ledger().reservedUsd,.03);
  await runDesignFleet({...one.base,requestDesign});assert.equal(calls,1);
  await runDesignFleet({...one.base,evaluationHash:'c'.repeat(64),requestDesign});assert.equal(calls,2);assert.equal(one.store.ledger().reservedUsd,.06);
});
test('model-specific403 does not substitute or stop other verified image models',async t=>{
  const one=options(t);const original=one.base.requestDesign;
  const result=await runDesignFleet({...one.base,requestDesign:async(task,opts)=>{
    if(opts.model==='free/nano-banana-2')throw Object.assign(new Error('Not entitled'),{status:403,code:'DESIGN_ACCESS_DENIED'});
    return original(task,opts);
  }});
  assert.equal(result.agents.find(a=>a.model==='free/nano-banana-2').attempted,false);assert.equal(result.coverage.generated,5);
  assert.ok(result.agents.filter(a=>a.model!=='free/nano-banana-2').every(a=>a.status==='complete'));
});
test('provider401 stops further image calls and leaves a durable global authentication circuit',async t=>{
  const one=options(t);let calls=0;const result=await runDesignFleet({...one.base,requestDesign:async()=>{calls++;throw Object.assign(new Error('Authentication failed'),{status:401,code:'DESIGN_HTTP_ERROR'});}});
  assert.equal(calls,1);assert.equal(result.coverage.attempted,0);assert.ok(one.store.events().some(e=>e.kind==='fleet-provider-circuit-open'));
});
test('an adapter response without dispatch or mismatched raster metadata cannot count as generated work',async t=>{
  const one=options(t,DESIGN_CATALOG.filter(m=>m.id==='nano-banana-2'));const original=one.base.requestDesign;
  const result=await runDesignFleet({...one.base,requestDesign:async(task,opts)=>{const response=await original(task,opts);response.width=1024;return response;}});
  assert.equal(result.coverage.attempted,1);assert.equal(result.coverage.generated,0);assert.equal(result.agents[0].code,'DESIGN_IMAGE_METADATA_MISMATCH');
  const two=options(t,DESIGN_CATALOG.filter(m=>m.id==='nano-banana-2'));
  const noDispatch=await runDesignFleet({...two.base,requestDesign:async()=>({contributionKind:'design-concept',imageBytes:IMAGE})});
  assert.equal(noDispatch.coverage.attempted,0);assert.equal(noDispatch.coverage.generated,0);assert.equal(noDispatch.agents[0].code,'DESIGN_DISPATCH_EVIDENCE_MISSING');
});
test('shared weekly ledger prevents new image charges and image byte bounds cannot bypass validation',async t=>{
  const one=options(t,DESIGN_CATALOG.filter(m=>m.id==='nano-banana-2'));
  one.store.setControl('running');one.store.enqueue({id:'prior-spend'});const prior=one.store.claim('prior');const id=one.store.reserve('prior-spend','prior',prior.fence,{usd:20,requestLimit:1,maxUsd:20,hourUsd:20,dayUsd:20,weekUsd:20,monthUsd:80});
  one.store.dispatch(id,'prior',prior.fence);one.store.settle(id,'prior',prior.fence,{reportedUsd:20});one.store.finish('prior-spend','prior',prior.fence,{status:'complete'});
  const blocked=await runDesignFleet(one.base);assert.equal(one.calls(),0);assert.equal(blocked.agents[0].code,'BUDGET_LIMIT');
  const two=options(t,DESIGN_CATALOG.filter(m=>m.id==='nano-banana-2'));const original=two.base.requestDesign;
  const bad=await runDesignFleet({...two.base,requestDesign:async(task,opts)=>{const response=await original(task,opts);response.imageBytes=Buffer.alloc(4*1024*1024+1);return response;}});
  assert.equal(bad.coverage.generated,0);assert.equal(bad.agents[0].code,'DESIGN_IMAGE_SIZE_LIMIT');
});
test('actual HTTP adapter diagnostics survive rows, durable tasks, metadata artifacts and cache reuse without replay',async t=>{
  const one=options(t,DESIGN_CATALOG.filter(m=>m.id==='nano-banana-2'));let httpCalls=0;
  const requestDesign=(task,opts)=>requestDesignConcept(task,{...opts,fetchImpl:async()=>{
    httpCalls++;return new Response(JSON.stringify({error:{code:'upstream_error',type:'server_error',param:'model',message:'Unavailable Bearer confidential-token test-key-not-real'}}),
      {status:503,headers:{'x-request-id':'design-http-503','retry-after':'30'}});
  }});
  const result=await runDesignFleet({...one.base,requestDesign}),row=result.agents[0];
  assert.equal(httpCalls,1);assert.equal(row.code,'UPSTREAM_HTTP');assert.equal(row.attempted,true);assert.equal(row.errorDetails.httpStatus,503);assert.equal(row.errorDetails.requestId,'design-http-503');
  assert.equal(row.errorDetails.retryAfterMs,30000);assert.doesNotMatch(JSON.stringify(result),/confidential-token|test-key-not-real/);
  const stored=one.store.getTask(row.taskId);assert.deepEqual(stored.result.errorDetails,row.errorDetails);
  const metadata=JSON.parse(one.store.readArtifact(stored.result.rawMetadataHash));assert.deepEqual(metadata.errorDetails,row.errorDetails);
  const event=one.store.events(row.taskId).find(e=>e.kind==='design-http-failure');assert.deepEqual(event.detail.errorDetails,row.errorDetails);
  assert.equal(one.store.ledger().unknownBillingRequests,1);assert.equal(one.store.ledger().reservedUsd,.03);
  const reused=await runDesignFleet({...one.base,requestDesign});assert.equal(httpCalls,1);assert.deepEqual(reused.agents[0].errorDetails,row.errorDetails);
  assert.equal(one.store.ledger().reservedUsd,.03);assert.equal(one.store.ledger().unknownBillingRequests,1);
});
test('free image passes private allowance admission into the durable store and wallet-zero cannot release its hold',async t=>{
  const one=options(t,DESIGN_CATALOG.filter(m=>m.id==='free/nano-banana-2'));
  const requestDesign=(task,opts)=>requestDesignConcept(task,{...opts,fetchImpl:async url=>url.endsWith('/subscription')?
    new Response(JSON.stringify({allowed:true,mode:'subscription',unlimited:false,tokens_remaining:10000000,expires_at_utc:new Date(Date.now()+3600000).toISOString()})):
    new Response(JSON.stringify({data:[{b64_json:IMAGE.toString('base64')}],usage:{cost_tokens:0,allowance_tokens:1}}))});
  const result=await runDesignFleet({...one.base,requestDesign});assert.equal(result.coverage.generated,1);assert.equal(one.store.ledger().reportedUsd,0);
  const allowance=one.store.allowanceLedger();assert.equal(allowance.attempts.length,1);
  const row=allowance.attempts[0];assert.equal(row.reserved_units,5000000);assert.equal(row.charged_units,5000000);assert.equal(row.reported_units,null);assert.equal(row.estimated_units,5000000);
  assert.doesNotMatch(JSON.stringify(result),/remainingUnits|observedAt|expiresAt|periodKey/);
});
test('free image adapter cannot omit its unit reservation even when wallet reservation is zero',async t=>{
  const one=options(t,DESIGN_CATALOG.filter(m=>m.id==='free/nano-banana-2'));
  const result=await runDesignFleet({...one.base,requestDesign:async(task,opts)=>{await opts.reserve({usd:0});throw new Error('must not dispatch');}});
  assert.equal(result.agents[0].code,'ALLOWANCE_UNVERIFIED');assert.equal(result.coverage.attempted,0);assert.equal(one.store.ledger().requests,0);
});
function legacyZeroDispatch(store,{model}={}){
  const id='historic-zero',actorId=model?'design-'+createHash('sha256').update(model).digest('hex').slice(0,24):'unattributed-worker';
  store.setControl('running');store.enqueue({id,actorId,maxAttempts:1});const lease=store.claim('historic-worker');
  const attempt=store.reserve(id,'historic-worker',lease.fence,{usd:0,requestLimit:1,maxUsd:3,hourUsd:3,dayUsd:3,weekUsd:20,monthUsd:80});
  store.dispatch(attempt,'historic-worker',lease.fence);
  if(model)store.event(id,'design-dispatched',{model});
  store.settle(attempt,'historic-worker',lease.fence,{reportedUsd:0});store.finish(id,'historic-worker',lease.fence,{status:'complete'});
  return store.ledger().attempts.find(row=>row.id===attempt);
}
test('standalone image fleet blocks free admission for an unattributed historic zero-dollar dispatch while paid work continues',async t=>{
  const one=options(t,DESIGN_CATALOG.filter(m=>['free/nano-banana-2','nano-banana-2'].includes(m.id))),original=legacyZeroDispatch(one.store);
  const result=await runDesignFleet(one.base),free=result.agents.find(a=>a.model==='free/nano-banana-2'),paid=result.agents.find(a=>a.model==='nano-banana-2');
  assert.equal(free.code,'ALLOWANCE_LEGACY_MAPPING_REQUIRED');assert.equal(free.attempted,false);assert.equal(paid.status,'complete');assert.equal(one.calls(),1);
  assert.deepEqual(one.store.ledger().attempts.find(row=>row.id===original.id),original);assert.equal(one.store.allowanceLedger().requests,0);
});
test('standalone image fleet imports a mapped legacy free hold before reserving new free work without replaying old tasks',async t=>{
  const one=options(t,DESIGN_CATALOG.filter(m=>m.id==='free/nano-banana-2')),original=legacyZeroDispatch(one.store,{model:'free/nano-banana-2'});
  const result=await runDesignFleet(one.base);assert.equal(result.agents[0].status,'complete');assert.equal(one.calls(),1);
  const ledger=one.store.allowanceLedger();assert.equal(ledger.requests,2);assert.equal(ledger.reservedUnits,10000000);assert.equal(ledger.attempts.filter(a=>a.legacy).length,1);
  assert.deepEqual(one.store.ledger().attempts.find(row=>row.id===original.id),original);
  await runDesignFleet(one.base);assert.equal(one.calls(),1);assert.equal(one.store.allowanceLedger().requests,2);
});

// ---- one retry after a fast gateway rejection, with Retry-After honoured for the whole image route ----
// The real adapter against a scripted gateway. `answer(model,n)` decides the n-th POST: 'ok', or a 502 with Retry-After 60.
function gatewayRun(t,{catalog=DESIGN_CATALOG,answer,limit=6,slowMs=0,extra={}}={}){
  const one=options(t,catalog),log=[],waits=[];let clock=Date.now(),posts=0;
  const fetchImpl=async(url,init)=>{
    if(url.endsWith('/subscription'))return new Response(JSON.stringify({allowed:true,mode:'subscription',unlimited:false,tokens_remaining:100000000,expires_at_utc:new Date(Date.now()+3600000).toISOString()}));
    const model=JSON.parse(init.body).model,n=++posts;log.push({post:model});
    if(answer(model,n)==='ok')return new Response(JSON.stringify({data:[{b64_json:IMAGE.toString('base64')}],usage:model.startsWith('free/')?{cost_tokens:0,allowance_tokens:1}:{cost_tokens:20000}}));
    clock+=slowMs;return new Response('<html>Bad Gateway</html>',{status:502,headers:{'content-type':'text/html','retry-after':'60'}});
  };
  const base={...one.base,...(limit===null?{}:{gatewayRetryLimit:limit}),now:()=>clock,waitImpl:async ms=>{waits.push(ms);log.push({wait:ms});clock+=ms;},
    requestDesign:(task,opts)=>requestDesignConcept(task,{...opts,fetchImpl}),...extra};
  return {...one,base,log,waits,posts:()=>posts,advance:ms=>{clock+=ms;}};
}
test('an image 502 with Retry-After 60 is retried once after one 60 s wait; the first hold stays and the retry image is used',async t=>{
  const made=gatewayRun(t,{answer:(model,n)=>model==='nano-banana-2'&&n===2?'502':'ok'}),result=await runDesignFleet(made.base);
  assert.equal(made.posts(),7);assert.deepEqual(made.waits,[60000]);
  assert.deepEqual(made.log.slice(0,4),[{post:'free/nano-banana-2'},{post:'nano-banana-2'},{wait:60000},{post:'nano-banana-2'}],'nothing is posted during the cooldown');
  assert.equal(result.agents.length,6);assert.equal(result.coverage.complete,true);assert.equal(result.coverage.generated,6);assert.equal(result.artifacts.length,6);
  const row=result.agents[1];assert.equal(row.model,'nano-banana-2');assert.equal(row.status,'complete');assert.ok(row.artifact);
  const tasks=made.store.listTasks().filter(task=>task.actorId===made.store.getTask(row.taskId).actorId);assert.equal(tasks.length,2);
  const first=tasks.find(task=>task.id!==row.taskId);assert.equal(first.status,'failed');assert.equal(first.stage,'design-concept');assert.equal(made.store.getTask(row.taskId).stage,'design-concept');
  assert.deepEqual(row.gatewayRetryOf,{taskId:first.id,code:'UPSTREAM_HTTP',httpStatus:502});
  const held=made.store.ledger(first.id).attempts;assert.equal(held.length,1);assert.equal(held[0].state,'unknown');assert.equal(held[0].charged_usd,.03,'the first hold stays at the flat price');
  assert.equal(made.store.ledger(row.taskId).attempts[0].state,'settled');assert.equal(made.store.ledger().requests,7);
  const rejection=made.store.events(first.id).find(e=>e.kind==='gateway-rejection').detail;
  assert.deepEqual({...rejection,elapsedMs:0,notBefore:0},{attemptId:held[0].id,model:'nano-banana-2',status:502,elapsedMs:0,bodyStatus:'not-json',retryAfterMs:60000,retryable:true,notBefore:0});
  assert.equal(made.store.events().filter(e=>e.kind==='design-unknown-flat-reservation-retained').length,1);
  const html=readFileSync(join(made.base.outputDir,result.galleryPath),'utf8');assert.equal((html.match(/<img /g)||[]).length,6);
  const again=await runDesignFleet(made.base);
  assert.equal(made.posts(),7,'a rerun makes no new call');assert.deepEqual(made.waits,[60000]);assert.equal(again.coverage.complete,true);
  assert.equal(again.agents[1].taskId,row.taskId);assert.equal(again.agents[1].reused,true);assert.deepEqual(again.agents[1].gatewayRetryOf,row.gatewayRetryOf);assert.ok(again.agents[1].artifact);
  for(const gatewayRetryLimit of [-1,7,1.5,'1'])await assert.rejects(runDesignFleet({...options(t).base,gatewayRetryLimit}),{code:'INVALID_DESIGN_LIMIT'});
});
test('a route that keeps answering 502 is waited for three times at most; the remaining images are not dispatched and hold nothing',async t=>{
  const made=gatewayRun(t,{answer:()=>'502'}),result=await runDesignFleet(made.base);
  assert.deepEqual(made.waits,[60000,60000,60000]);assert.ok(made.waits.reduce((a,b)=>a+b,0)<=195000);
  assert.equal(made.posts(),4);assert.deepEqual(made.log.map(e=>e.post||'wait'),['free/nano-banana-2','wait','free/nano-banana-2','wait','nano-banana-2','wait','nano-banana-2']);
  assert.deepEqual(result.agents.map(a=>[a.status,a.code,a.retryCode||null,a.attempted]),[['failed','UPSTREAM_HTTP','UPSTREAM_HTTP',true],['failed','UPSTREAM_HTTP','UPSTREAM_HTTP',true],
    ...Array(4).fill(['blocked','DESIGN_GATEWAY_COOLDOWN',null,false])]);
  assert.equal(made.store.ledger().requests,4,'no hold is created for an image that was not dispatched');assert.equal(made.store.listTasks().length,4);
  assert.equal(made.store.ledger().unknownBillingRequests,4);assert.equal(made.store.ledger().reservedUsd,.06);
});
test('a slow 502, the default limit and a full workflow never retry an image',async t=>{
  const paid=DESIGN_CATALOG.filter(m=>m.id==='nano-banana-2');
  let made=gatewayRun(t,{catalog:paid,answer:(model,n)=>n===1?'502':'ok',slowMs:20000}),result=await runDesignFleet(made.base);
  assert.equal(made.posts(),1,'a 502 that took 20 s may have run the model');assert.deepEqual(made.waits,[]);assert.equal(result.agents[0].status,'failed');
  assert.equal(made.store.events().some(e=>e.kind==='gateway-rejection'),false);
  made=gatewayRun(t,{catalog:paid,answer:(model,n)=>n===1?'502':'ok',limit:null});result=await runDesignFleet(made.base);
  assert.equal(made.posts(),1);assert.deepEqual(made.waits,[]);assert.equal(result.agents[0].retryCode,undefined);assert.equal(made.store.events().filter(e=>e.kind==='gateway-rejection').length,1);
  // the shared workflow must keep one request free for the visual review
  for(const [used,retried] of [[62,false],[61,true]]){
    made=gatewayRun(t,{catalog:paid,answer:(model,n)=>n===1?'502':'ok',extra:{workflowId:'fleet-shared-workflow'}});
    made.store.setControl('running');
    for(let i=0;i<used;i++){const id='text-'+i;made.store.enqueue({id,workflowId:'fleet-shared-workflow',stage:'fleet-primary',maxAttempts:1});const lease=made.store.claim('text-worker');
      const attempt=made.store.reserve(id,'text-worker',lease.fence,{usd:0,requestLimit:64,maxUsd:3,hourUsd:3,dayUsd:3,weekUsd:20,monthUsd:80});
      made.store.dispatch(attempt,'text-worker',lease.fence);made.store.settle(attempt,'text-worker',lease.fence,{reportedUsd:0});made.store.finish(id,'text-worker',lease.fence,{status:'complete'});}
    result=await runDesignFleet(made.base);
    assert.equal(made.posts(),retried?2:1);assert.equal(result.agents[0].retryCode,retried?undefined:'DESIGN_RETRY_REQUEST_LIMIT');assert.equal(result.agents[0].status,retried?'complete':'failed');
    assert.equal(made.store.ledger().attempts.filter(a=>a.workflow_id==='fleet-shared-workflow').length,63,'one of the 64 requests is left for the review');
  }
});
