import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {OrgStore,ALLOWANCE_LIMITS} from './store.mjs';
import {MODEL_CATALOG,textAllowanceReservationUnits} from './model-catalog.mjs';
import {runModelFleet,buildFleetAssignments,buildMetricFacts,validateMetricClaims,REPAIR_NOTES,AMBIGUOUS_BILLING_CLEAR_USD} from './model-fleet.mjs';
import {getVerifiedModelPrice} from './model-catalog.mjs';
import {openWalletWindow} from './wallet-evidence.mjs';
import {isPlainClassifier,PLAIN_CLASSIFIER_PROTOCOL,validatePlainClassificationResponse,expectedPlainClassificationLabel} from './plain-classifier.mjs';
import {FREE_DREX_DECISION_MODEL,FREE_DREX_DECISION_PROTOCOL,validateDecisionResponse} from './decision-provider.mjs';
import {FREE_DREX_ROUTING_MESSAGE,findFreeDrexRoutingEvidence,freeDrexDecisionAdmission} from './route-evidence.mjs';

const contexts={developmentContext:{metrics:{attempted:6,diagnosticPasses:2,misclassifiedEdges:0},pdfReview:{checked:6,failed:0}},
  aggregateContext:{metrics:{attempted:12,diagnosticPasses:4,reviewRequired:8,misclassifiedEdges:0,
    splits:{validation:{cases:3,diagnosticPasses:1},holdout:{cases:3,diagnosticPasses:2}}},pdfReview:{checked:12,failed:0}}};
const THREE=MODEL_CATALOG.filter(m=>['gpt-6.2-astra','gemini-4-hydrogen','claude-opus-5.5'].includes(m.id));
function fixture(t){const directory=mkdtempSync(path.join(tmpdir(),'roof-fleet-')),store=new OrgStore(directory);
  t.after(()=>{store.close();rmSync(directory,{recursive:true,force:true});});return store;}
function payload(role){return {
  ceo:{priority:90,requestedDecision:'approve'},extraction:{observations:[]},reference:{propertyGroup:'generated',referenceTier:'synthetic',split:'development',contradictions:[]},
  engineering:{hypothesis:'Investigate unsupported edges.',patchArtifact:null,predictedMetric:'Reduce extra edges without dropping cases.'},
  critique:{counterexamples:[],recommendation:'Run independent checks.'},verification:{evidenceIds:[]},reporting:{reportArtifact:null},
  operations:{operation:'diagnose',targetRevision:null,rollbackTarget:null}}[role];}
function response(task,options){
  const result={schemaVersion:1,taskId:task.id,role:task.role,sourceRevision:task.sourceRevision,datasetRevision:task.datasetRevision,
    candidateHash:task.candidateHash,policyVersion:task.policyVersion,inputHashes:task.inputHashes,decision:'pass',findings:[],artifactRefs:[],summary:'Advisory synthetic result.',
    payload:payload(task.role),metricClaims:{...options.context.trustedMetricFacts}};
  if(task.constraints.reviewTaskId)result.peerReview={taskId:task.constraints.reviewTaskId,decision:'pass',findings:['Compared the supplied deterministic counts and source scope for this exact task.']};
  return {result,execution:{requestedModel:options.model,returnedModel:options.model,reportedUsd:.0001}};
}
function freeHold(model){return {reservedUnits:textAllowanceReservationUnits(model),remainingUnits:1000000000,observedAt:Date.now(),expiresAt:Date.now()+3600000,periodKey:'test-subscription-period',unlimited:false};}
function seedRoutingFailure(store,{status=400,message=FREE_DREX_ROUTING_MESSAGE,model=FREE_DREX_DECISION_MODEL}={}){
 const task={schemaVersion:1,id:'retained-free-drex-chat',role:'operations',actorId:'retained-chat-worker',sourceRevision:'prior-source',datasetRevision:'prior-data',candidateHash:'9'.repeat(64),policyVersion:PLAIN_CLASSIFIER_PROTOCOL,inputHashes:['8'.repeat(64)],maxAttempts:1};
 store.setControl('running');store.enqueue(task);const lease=store.claim('legacy-worker');
 const id=store.reserve(task.id,'legacy-worker',lease.fence,{usd:0,requestLimit:2,maxUsd:0,hourUsd:3,dayUsd:3,weekUsd:20,monthUsd:80,allowance:freeHold(FREE_DREX_DECISION_MODEL)});
 store.dispatch(id,'legacy-worker',lease.fence);store.event(task.id,'fleet-dispatched',{model,requestProtocol:PLAIN_CLASSIFIER_PROTOCOL});
 store.settle(id,'legacy-worker',lease.fence,{reportedUsd:null});store.finish(task.id,'legacy-worker',lease.fence,{status:'failed',error:'UPSTREAM_HTTP',result:{code:'UPSTREAM_HTTP',errorDetails:{httpStatus:status,type:'invalid_request_error',message,bodyStatus:'parsed'}}});
 store.event(null,'fleet-model-circuit-open',{model,code:'UPSTREAM_HTTP',status,requestProtocol:PLAIN_CLASSIFIER_PROTOCOL});return {taskId:task.id,attemptId:id};
}
function options(store,catalog=THREE,extra={}){return {store,catalog,evaluationHash:'a'.repeat(64),sourceRevision:'test-source',inputHash:'b'.repeat(64),...contexts,
  paidAllowed:true,apiKey:'not-real-test-key',minimumDispatchIntervalMs:0,
  verifyModels:async()=>({ids:catalog.map(m=>m.id),checkedAt:new Date().toISOString()}),
  requestRole:async(task,opts)=>{const free=opts.model.startsWith('free/');const id=await opts.reserve({usd:free?0:.01,...(free?{allowance:freeHold(opts.model)}:{})});await opts.onDispatch(id);const receipt=opts.model===FREE_DREX_DECISION_MODEL?await opts.authorizeDecisionRoute():null;await opts.onUsage(id,{reportedUsd:free?0:.0001,...(free?{reportedAllowanceUnits:0}:{})});
    if(opts.model===FREE_DREX_DECISION_MODEL){
      const rawDecision={object:'decision',model:opts.model,answers:{review_queue:{type:'choice',choice:'geometry_review'}}};
      const execution={requestedModel:opts.model,returnedModel:opts.model,reportedUsd:0,promptVersion:FREE_DREX_DECISION_PROTOCOL,settings:{route:'decisions',protocol:FREE_DREX_DECISION_PROTOCOL},routeMigration:receipt};
      opts.onResponse?.({execution,content:JSON.stringify(rawDecision),contributionKind:'typed-decision'});
      return {...validateDecisionResponse(rawDecision,opts.context,{model:opts.model}),execution};
    }
    return response(task,opts);},...extra};}
test('all catalog IDs receive distinct concrete assignments, one CEO last and alias reviewers excluded',()=>{
  const assignments=buildFleetAssignments();assert.equal(assignments.length,MODEL_CATALOG.length);
  assert.equal(new Set(assignments.map(a=>a.model)).size,MODEL_CATALOG.length);
  assert.equal(new Set(assignments.map(a=>a.task)).size,MODEL_CATALOG.length);
  assert.equal(assignments.at(-1).role,'ceo');assert.equal(assignments.filter(a=>a.role==='ceo').length,1);
  for(const model of ['drex-v2.0','jev-1.13','free/drex-v2.0','free/hy4-flash'])assert.equal(assignments.find(a=>a.model===model).mayReview,false);
});
test('metric claims preserve exact numerical zeros and reject contradicted claims or invented keys',()=>{
  const facts=buildMetricFacts(contexts.aggregateContext);assert.equal(facts['metrics.reviewRequired'],8);assert.equal(facts['metrics.misclassifiedEdges'],0);
  assert.equal(validateMetricClaims({...facts},facts),true);
  assert.throws(()=>validateMetricClaims({...facts,'metrics.reviewRequired':6},facts),{code:'METRIC_CLAIMS_MISMATCH'});
  assert.throws(()=>validateMetricClaims({...facts,invented:1},facts),{code:'METRIC_CLAIMS_MISMATCH'});
  assert.throws(()=>buildMetricFacts({metrics:{attempted:12,diagnosticPasses:4,reviewRequired:6}}),{code:'TRUSTED_FACT_CONTRADICTION'});
});
test('three real store assignments dispatch once each, CEO last, and independent closing review completes coverage',async t=>{
  const store=fixture(t),calls=[];const base=options(store);
  const result=await runModelFleet({...base,requestRole:async(task,opts)=>{calls.push({model:opts.model,task,context:opts.context});return base.requestRole(task,opts);}});
  assert.equal(result.coverage.assigned,3);assert.equal(result.coverage.attempted,3);assert.equal(result.coverage.validContributions,3,JSON.stringify(result.agents.map(a=>({model:a.model,code:a.code,status:a.status}))));
  assert.equal(result.coverage.independentlyReviewed,3);assert.equal(result.coverage.complete,true);
  assert.equal(result.agents.at(-1).role,'ceo');assert.ok(calls.length>3&&calls.length<=6);
  for(const row of result.agents){assert.equal(row.attempted,true);assert.equal(row.reviewStatus,'complete');assert.notEqual(row.model,row.reviewerModel);}
  assert.equal(calls.filter(c=>c.task.stage==='fleet-primary').at(-1).task.role,'ceo');
  assert.equal(calls.find(c=>c.task.role==='ceo').context.trustedMetricFacts['metrics.reviewRequired'],8);
  assert.equal(calls.find(c=>c.task.role!=='ceo').context.trustedMetricFacts['metrics.attempted'],6);
});
test('same evaluation reuses results despite durable rotation and does not dispatch or charge again',async t=>{
  const store=fixture(t);let sent=0;const base=options(store),requestRole=async(task,opts)=>{sent++;return base.requestRole(task,opts);};
  const first=await runModelFleet({...base,requestRole}),count=sent,charge=store.ledger().reportedUsd;
  const second=await runModelFleet({...base,requestRole});
  assert.equal(first.planHash,second.planHash);assert.equal(sent,count);assert.equal(store.ledger().reportedUsd,charge);
  assert.equal(second.coverage.complete,true);assert.ok(second.agents.every(a=>a.reused));
});
test('explicit zero request limit never dispatches and still reports every assigned model',async t=>{
  const store=fixture(t);let calls=0;const result=await runModelFleet(options(store,THREE,{limits:{requestLimit:0},requestRole:async()=>{calls++;}}));
  assert.equal(calls,0);assert.equal(result.coverage.attempted,0);assert.equal(result.agents.length,3);assert.ok(result.agents.every(a=>a.code==='CYCLE_REQUEST_LIMIT'));
});
test('reserving without a dispatch never counts as model use or a valid completed contribution',async t=>{
  const store=fixture(t);const result=await runModelFleet(options(store,THREE,{requestRole:async(task,opts)=>{await opts.reserve({usd:.01});return response(task,opts);}}));
  assert.equal(result.coverage.attempted,0);assert.equal(result.coverage.validContributions,0);assert.ok(result.agents.every(a=>a.code==='DISPATCH_EVIDENCE_MISSING'));
});
test('model-specific403 blocks only that model across new evaluations',async t=>{
  const store=fixture(t),base=options(store);let failed=0;
  const requestRole=async(task,opts)=>{if(opts.model==='gemini-4-hydrogen'){failed++;const id=await opts.reserve({usd:.01});await opts.onDispatch(id);await opts.onUsage(id,{reportedUsd:0});throw Object.assign(new Error('Entitlement denied'),{status:403,code:'UPSTREAM_HTTP'});}return base.requestRole(task,opts);};
  const first=await runModelFleet({...base,requestRole});assert.equal(first.agents.find(a=>a.model==='gemini-4-hydrogen').code,'UPSTREAM_HTTP');
  assert.ok(first.agents.some(a=>a.model!=='gemini-4-hydrogen'&&a.attempted));
  const second=await runModelFleet({...base,evaluationHash:'c'.repeat(64),requestRole});assert.equal(failed,1);
  assert.equal(second.agents.find(a=>a.model==='gemini-4-hydrogen').code,'MODEL_RECONCILIATION_REQUIRED');
});
test('provider401 prevents hammering unrelated models, preserves actual first dispatch',async t=>{
  const store=fixture(t);let sent=0;
  const result=await runModelFleet(options(store,THREE,{requestRole:async(task,opts)=>{sent++;const id=await opts.reserve({usd:.01});await opts.onDispatch(id);await opts.onUsage(id,{reportedUsd:0});throw Object.assign(new Error('Auth denied'),{status:401,code:'UPSTREAM_HTTP'});}}));
  assert.equal(sent,1);assert.equal(result.coverage.attempted,1);assert.equal(result.agents.filter(a=>a.code==='PROVIDER_AUTH_RECONCILIATION_REQUIRED').length,2);
});
test('unknown billing survives crash recovery and same-model dispatch is not replayed',async t=>{
  const store=fixture(t);let sent=0;
  const base=options(store,THREE,{requestRole:async(task,opts)=>{sent++;const id=await opts.reserve({usd:.01});await opts.onDispatch(id);throw Object.assign(new Error('Unknown network outcome'),{code:'NETWORK_ERROR'});}});
  await runModelFleet(base);const count=sent;assert.ok(store.ledger().unknownBillingRequests>0);
  await runModelFleet(base);assert.equal(sent,count);
});
test('a new free evaluation can use separately held allowance after a timeout without replaying the old request',async t=>{
  const store=fixture(t),catalog=MODEL_CATALOG.filter(m=>m.id==='free/gpt-6-luna');let calls=0;
  const first=options(store,catalog,{requestRole:async(task,opts)=>{calls++;const id=await opts.reserve({usd:0,allowance:freeHold(opts.model)});await opts.onDispatch(id);await opts.onUsage(id,{reportedUsd:null});throw Object.assign(new Error('Ambiguous free response'),{code:'TIMEOUT'});}});
  await runModelFleet(first);const old=JSON.stringify(store.ledger().attempts);await runModelFleet(first);assert.equal(calls,1);
  const fresh=await runModelFleet({...options(store,catalog),evaluationHash:'c'.repeat(64)});
  assert.equal(fresh.coverage.attempted,1);assert.equal(fresh.coverage.validContributions,1);
  assert.equal(JSON.stringify(store.ledger().attempts.slice(0,1)),old);assert.ok(store.allowanceLedger().unknownUnits>0);
});
test('free allowance cannot bypass permanent model errors or omit its weighted hold',async t=>{
  const store=fixture(t),catalog=MODEL_CATALOG.filter(m=>m.id==='free/gpt-6-luna');
  const noHold=await runModelFleet(options(store,catalog,{requestRole:async(task,opts)=>{await opts.reserve({usd:0});}}));
  assert.equal(noHold.coverage.attempted,0);assert.equal(noHold.agents[0].code,'ALLOWANCE_RESERVATION_MISSING');
  const denied=options(store,catalog,{evaluationHash:'d'.repeat(64),requestRole:async(task,opts)=>{const id=await opts.reserve({usd:0,allowance:freeHold(opts.model)});await opts.onDispatch(id);await opts.onUsage(id,{reportedUsd:0});throw Object.assign(new Error('Denied'),{code:'UPSTREAM_HTTP',status:403});}});
  await runModelFleet(denied);const again=await runModelFleet({...options(store,catalog),evaluationHash:'e'.repeat(64)});
  assert.equal(again.coverage.attempted,0);assert.equal(again.agents[0].code,'MODEL_RECONCILIATION_REQUIRED');
});
test('allowance qualification rejects paid or malformed selections before roster or inference',async t=>{
  const store=fixture(t);let calls=0;
  for(const selectedModelIds of [['gpt-6.2-astra'],[],['free/gpt-6-luna','free/gpt-6-luna'],[123]])
    await assert.rejects(runModelFleet(options(store,MODEL_CATALOG,{selectedModelIds,verifyModels:async()=>{calls++;}})),{code:'INVALID_ALLOWANCE_SELECTION'});
  assert.equal(calls,0);
});
test('design headroom defers free text and cached replay preserves its reason without new work',async t=>{
  const store=fixture(t),catalog=MODEL_CATALOG.filter(m=>m.id==='free/gpt-6-luna');let calls=0;
  const base=options(store,catalog,{allowanceReserveUnits:5000000,requestRole:async(task,opts)=>{
    calls++;await opts.reserve({usd:0,allowance:freeHold(opts.model)});
  }});
  const planned=await runModelFleet({...base,paidAllowed:false});
  store.enqueue({id:'prime-design-capacity',workflowId:'fleet-'+planned.planHash.slice(0,32)});const lease=store.claim('prime-worker');
  const id=store.reserve(lease.id,'prime-worker',lease.fence,{usd:0,requestLimit:64,maxUsd:3,hourUsd:3,dayUsd:3,weekUsd:20,monthUsd:80,allowance:{...freeHold(catalog[0].id),reservedUnits:ALLOWANCE_LIMITS.workflowUnits-10000000}});
  store.dispatch(id,'prime-worker',lease.fence);store.settle(id,'prime-worker',lease.fence,{reportedUsd:0});store.finish(lease.id,'prime-worker',lease.fence,{status:'complete'});
  const first=await runModelFleet(base),again=await runModelFleet(base);
  for(const result of [first,again]){assert.equal(result.agents[0].status,'deferred',JSON.stringify(result.agents[0]));assert.equal(result.agents[0].code,'ALLOWANCE_DESIGN_CAPACITY_RESERVED');assert.equal(result.agents[0].attempted,false);}
  assert.equal(calls,1);assert.equal(store.allowanceLedger().reservedUnits,ALLOWANCE_LIMITS.workflowUnits-10000000);assert.equal(store.ledger().requests,1);
});
test('subscription requests receive longer bounded output and keep a fenced lease alive through preflight and streaming',async t=>{
 const store=fixture(t),catalog=MODEL_CATALOG.filter(m=>m.id==='free/gpt-6-luna');let clock=0,beat,cancelled=0;
 store.now=()=>clock;
 const result=await runModelFleet(options(store,catalog,{now:()=>clock,scheduleHeartbeat:callback=>{beat=callback;return 'test-heartbeat';},cancelHeartbeat:handle=>{assert.equal(handle,'test-heartbeat');cancelled++;},requestRole:async(task,opts)=>{
   assert.equal(task.constraints.maxRuntimeMs,120000);assert.equal(task.constraints.maxOutputTokens,8000);assert.equal(opts.timeoutMs,120000);
   clock+=20000;const allowance={...freeHold(opts.model),observedAt:clock,expiresAt:clock+3600000};
   const id=await opts.reserve({usd:0,allowance});await opts.onDispatch(id);
   clock+=90000;beat();clock+=20000;
   assert.equal(opts.signal.aborted,false);await opts.onUsage(id,{reportedUsd:0,reportedAllowanceUnits:0});return response(task,opts);
 }}));
 assert.equal(result.coverage.validContributions,1);assert.equal(cancelled,1);assert.equal(store.ledger().requests,1);
});
test('exact retained routing400 authorizes one typed probe and never erases old history',async t=>{
 const store=fixture(t),catalog=MODEL_CATALOG.filter(m=>m.id===FREE_DREX_DECISION_MODEL),old=seedRoutingFailure(store);
 const history=JSON.stringify(store.ledger(old.taskId)),first=await runModelFleet(options(store,catalog));
 assert.equal(first.coverage.validContributions,1,JSON.stringify(first.agents));assert.equal(first.agents[0].contributionKind,'typed-decision');assert.equal(first.agents[0].mayReview,false);
 assert.equal(store.events().filter(e=>e.kind==='decision-route-probe-dispatched').length,1);assert.equal(store.events().filter(e=>e.kind==='decision-route-qualified').length,1);
 assert.equal(JSON.stringify(store.ledger(old.taskId)),history);assert.equal(store.events().some(e=>e.kind==='plain-protocol-qualified'),false);
 const same=await runModelFleet(options(store,catalog));assert.equal(same.agents[0].reused,true);assert.equal(store.ledger().requests,2);
 const next=await runModelFleet({...options(store,catalog),evaluationHash:'c'.repeat(64)});assert.equal(next.coverage.validContributions,1);assert.equal(store.ledger().requests,3);
 assert.equal(store.events().filter(e=>e.kind==='decision-route-probe-dispatched').length,1);
});
test('missing or forged routing evidence cannot authorize a new route',async t=>{
 for(const bad of [null,{message:FREE_DREX_ROUTING_MESSAGE+' changed'},{model:'free/other-model'}]){
  const store=fixture(t),catalog=MODEL_CATALOG.filter(m=>m.id===FREE_DREX_DECISION_MODEL);if(bad)seedRoutingFailure(store,bad);
  let calls=0;const result=await runModelFleet(options(store,catalog,{requestRole:async()=>{calls++;}}));
  assert.equal(calls,0);assert.equal(result.agents[0].attempted,false);assert.equal(findFreeDrexRoutingEvidence(store),null);
 }
});
test('timeout and cancellation consume the migration across evaluations without qualifying or releasing holds',async t=>{
 for(const code of ['TIMEOUT','CANCELLED']){
  const store=fixture(t),catalog=MODEL_CATALOG.filter(m=>m.id===FREE_DREX_DECISION_MODEL);seedRoutingFailure(store);
  const first=await runModelFleet(options(store,catalog,{requestRole:async(task,opts)=>{const id=await opts.reserve({usd:0,allowance:freeHold(opts.model)});await opts.onDispatch(id);if(code==='CANCELLED')store.cancel(task.id);else await opts.onUsage(id,{reportedUsd:null});throw Object.assign(new Error('Ambiguous new typed request'),{code});}}));
  assert.equal(first.coverage.validContributions,0);assert.equal(store.events().filter(e=>e.kind==='decision-route-qualified').length,0);
  const held=JSON.stringify(store.ledger()),units=store.allowanceLedger().unknownUnits;
  const next=await runModelFleet({...options(store,catalog),evaluationHash:'d'.repeat(64)});
  assert.equal(next.agents[0].attempted,false);assert.equal(JSON.stringify(store.ledger()),held);assert.equal(store.allowanceLedger().unknownUnits,units);
  assert.equal(store.events().filter(e=>e.kind==='decision-route-probe-dispatched').length,1);
 }
});
test('cached qualification requires fenced completion and original typed evidence',async t=>{
 const catalog=MODEL_CATALOG.filter(m=>m.id===FREE_DREX_DECISION_MODEL),store=fixture(t);seedRoutingFailure(store);
 const base=options(store,catalog),cancelled=await runModelFleet({...base,requestRole:async(task,opts)=>{const result=await base.requestRole(task,opts);store.cancel(task.id);return result;}});
 assert.equal(cancelled.coverage.validContributions,0);assert.equal(store.events().some(e=>e.kind==='decision-route-qualified'),false);
 const other=fixture(t);seedRoutingFailure(other);assert.equal((await runModelFleet(options(other,catalog))).coverage.validContributions,1);
 other.db.prepare("DELETE FROM events WHERE kind='decision-route-qualified'").run();const before=JSON.stringify(other.ledger());
 const replay=await runModelFleet({...options(other,catalog),requestRole:async()=>{throw Error('Cached success must not call provider');}});
 assert.equal(replay.coverage.validContributions,1);assert.equal(JSON.stringify(other.ledger()),before);assert.equal(other.events().filter(e=>e.kind==='decision-route-qualified').length,1);
});
test('typed migration never bypasses401,403,mismatch or a new route failure',async t=>{
 for(const block of [{status:403},{status:null,code:'MODEL_MISMATCH'},{status:400,code:'UPSTREAM_HTTP',requestProtocol:FREE_DREX_DECISION_PROTOCOL}]){
  const store=fixture(t),catalog=MODEL_CATALOG.filter(m=>m.id===FREE_DREX_DECISION_MODEL);seedRoutingFailure(store);store.event(null,'fleet-model-circuit-open',{model:FREE_DREX_DECISION_MODEL,...block});let calls=0;
  const result=await runModelFleet(options(store,catalog,{requestRole:async()=>{calls++;}}));assert.equal(calls,0);assert.equal(result.agents[0].code,'MODEL_RECONCILIATION_REQUIRED');
 }
 const store=fixture(t),catalog=MODEL_CATALOG.filter(m=>m.id===FREE_DREX_DECISION_MODEL);seedRoutingFailure(store);store.event(null,'fleet-provider-circuit-open',{status:401});
 assert.equal((await runModelFleet(options(store,catalog))).agents[0].code,'PROVIDER_AUTH_RECONCILIATION_REQUIRED');
});
test('compact selected cohort keeps original roles and separates primary from closing peer review',async t=>{
 const store=fixture(t);seedRoutingFailure(store);const selected=[FREE_DREX_DECISION_MODEL,'free/gemini-4-hydrogen','free/hy4-flash'];const seen=[];
 const base=options(store,MODEL_CATALOG,{selectedModelIds:selected,preserveCatalogRoles:true,deferPrimaryPeerReview:true,limits:{requestLimit:6,maxUsd:0}});
 const result=await runModelFleet({...base,requestRole:async(task,opts)=>{seen.push({task,opts});return base.requestRole(task,opts);}});
 assert.deepEqual(Object.fromEntries(result.agents.map(a=>[a.model,a.role])),{[FREE_DREX_DECISION_MODEL]:'operations','free/gemini-4-hydrogen':'verification','free/hy4-flash':'reporting'});
 assert.equal(result.agents.some(a=>a.role==='ceo'),false);assert.equal(result.coverage.validContributions,3,JSON.stringify(result.agents));
 const primary=seen.filter(x=>x.task.stage!=='fleet-closing-review');assert.equal(primary.length,3);for(const {task,opts}of primary){assert.equal(task.constraints.reviewTaskId,undefined);assert.equal(opts.context.peerReviewTarget,undefined);}
 assert.ok(result.closingReviews.length>0);assert.ok(seen.length<=6);assert.equal(seen.some(x=>x.task.stage==='fleet-closing-review'&&x.opts.model===FREE_DREX_DECISION_MODEL),false);
 for(const invalid of [{preserveCatalogRoles:'true',selectedModelIds:selected},{preserveCatalogRoles:true},{deferPrimaryPeerReview:'true'}])await assert.rejects(runModelFleet({...options(fixture(t)),...invalid}),{code:'INVALID_FLEET_INPUT'});
});
test('all45 models can contribute, typed routes and fallback alias do not perform peer review',async t=>{
  const store=fixture(t);seedRoutingFailure(store);const base=options(store,MODEL_CATALOG);const primary=[];
  const result=await runModelFleet({...base,requestRole:async(task,opts)=>{
    if(task.stage==='fleet-primary'||task.stage==='fleet-decision-route-primary')primary.push(opts.model);
    if(['drex-v2.0','jev-1.13'].includes(opts.model)){
      assert.equal(task.constraints.reviewTaskId,undefined);const id=await opts.reserve({usd:.01});await opts.onDispatch(id);await opts.onUsage(id,{reportedUsd:.0001});
      return {contributionKind:'typed-decision',typedDecision:{question:'review_queue',choice:'geometry_review'},validation:{valid:true,expectedLabel:'geometry_review',agreesWithExpected:true},execution:{requestedModel:opts.model,returnedModel:opts.model,reportedUsd:.0001}};
    }
    if(opts.model==='free/hy4-flash')assert.equal(task.constraints.reviewTaskId,undefined);
    return base.requestRole(task,opts);
  }});
  assert.equal(new Set(primary).size,MODEL_CATALOG.length);assert.equal(result.coverage.attempted,MODEL_CATALOG.length);
  assert.equal(result.coverage.validContributions,MODEL_CATALOG.length);assert.equal(result.coverage.independentlyReviewed,MODEL_CATALOG.length);
  assert.ok(result.closingReviews.length>=4);assert.ok(store.ledger().requests<=64);
});
test('fresh roster unknown IDs remain visible without invented pricing and removed IDs never dispatch',async t=>{
  const store=fixture(t);const result=await runModelFleet(options(store,THREE,{verifyModels:async()=>({ids:['gpt-6.2-astra','claude-opus-5.5','new-unknown-model'],checkedAt:new Date().toISOString()})}));
  assert.equal(result.agents.find(a=>a.model==='new-unknown-model').code,'PRICING_UNKNOWN');
  assert.equal(result.agents.find(a=>a.model==='gemini-4-hydrogen').code,'MODEL_ABSENT_FROM_ROSTER');assert.equal(result.coverage.assigned,4);
});
test('held-out case details are rejected before any roster or model request',async t=>{
  const store=fixture(t);let calls=0;
  await assert.rejects(runModelFleet(options(store,THREE,{developmentContext:{metrics:{attempted:1,diagnosticPasses:1},cases:[{split:'holdout'}]},verifyModels:async()=>{calls++;}})),{code:'HOLDOUT_LEAKAGE_BLOCKED'});
  assert.equal(calls,0);
});

test('zero runtime disables roster and inference and exposes every deferred model',async t=>{
  const store=fixture(t);let calls=0;
  const result=await runModelFleet(options(store,THREE,{runtimeMs:0,verifyModels:async()=>{calls++;},requestRole:async()=>{calls++;}}));
  assert.equal(calls,0);assert.equal(result.coverage.attempted,0);assert.ok(result.agents.every(a=>a.code==='FLEET_RUNTIME_LIMIT'));
});

test('advancing deadline never starts a new bounded call without remaining time',async t=>{
  // the first (non-streamed, 70 s) call fits in 90 s; after it neither a 70 s nor a streamed 120 s call does
  const store=fixture(t);let clock=100000,calls=0;const base=options(store);
  const result=await runModelFleet({...base,runtimeMs:90000,now:()=>clock,requestRole:async(task,opts)=>{calls++;const response=await base.requestRole(task,opts);clock+=50000;return response;}});
  assert.equal(calls,1);assert.equal(result.coverage.attempted,1);assert.ok(result.agents.filter(a=>!a.attempted).every(a=>a.code==='FLEET_RUNTIME_LIMIT'));
});

test('fresh public-catalog verification gates each dispatch and never silently uses stale prices',async t=>{
  const store=fixture(t);let calls=0;
  const blocked=await runModelFleet(options(store,THREE,{catalogAudit:{status:'unavailable',hash:'audit-unavailable'},requestRole:async()=>{calls++;}}));
  assert.equal(calls,0);assert.ok(blocked.agents.every(a=>a.code==='PUBLIC_CATALOG_UNVERIFIED'));
  const base=options(store);const partial=await runModelFleet({...base,evaluationHash:'d'.repeat(64),catalogAudit:{status:'verified',hash:'fresh-audit',issuesByModel:{'gemini-4-hydrogen':'PUBLISHED_PRICE_CHANGED'}},requestRole:async(task,opts)=>{calls++;return base.requestRole(task,opts);}});
  assert.equal(partial.agents.find(a=>a.model==='gemini-4-hydrogen').code,'PUBLISHED_PRICE_CHANGED');
  assert.ok(partial.agents.some(a=>a.model!=='gemini-4-hydrogen'&&a.attempted));
});

test('an empty or unavailable roster cannot claim zero-of-zero fleet completeness',async t=>{
  const store=fixture(t);await assert.rejects(runModelFleet(options(store,[],{paidAllowed:false})),{code:'INVALID_FLEET_CATALOG'});
  const blocked=await runModelFleet(options(store,THREE,{verifyModels:async()=>({ids:[],checkedAt:new Date().toISOString()})}));
  assert.equal(blocked.coverage.complete,false);assert.equal(blocked.coverage.attempted,0);
});

test('only verified paid routes stream (120 s, 8000 tokens); other paid routes stay non-streamed at 70 s and 2000',async t=>{
  const store=fixture(t),seen={};
  const hydrogenNoClaim={...THREE[1],capabilities:{...THREE[1].capabilities,streamingClaim:false}};
  const base=options(store,THREE);
  await runModelFleet({...base,requestRole:async(task,opts)=>{seen[opts.model]={stream:opts.stream,timeoutMs:opts.timeoutMs,maxRuntimeMs:task.constraints.maxRuntimeMs,maxOutputTokens:task.constraints.maxOutputTokens};return base.requestRole(task,opts);}});
  const streamed={stream:true,timeoutMs:120000,maxRuntimeMs:120000,maxOutputTokens:8000},plain={stream:undefined,timeoutMs:70000,maxRuntimeMs:70000,maxOutputTokens:2000};
  assert.deepEqual(seen['claude-opus-5.5'],streamed);assert.deepEqual(seen['gemini-4-hydrogen'],streamed);
  assert.deepEqual(seen['gpt-6.2-astra'],plain,'gpt-6.2-astra streams without usage, so it keeps the settled non-streamed path');
  const other=fixture(t),seen2={},base2=options(other,[hydrogenNoClaim]);
  await runModelFleet({...base2,requestRole:async(task,opts)=>{seen2[opts.model]={stream:opts.stream,timeoutMs:opts.timeoutMs,maxRuntimeMs:task.constraints.maxRuntimeMs,maxOutputTokens:task.constraints.maxOutputTokens};return base2.requestRole(task,opts);}});
  assert.deepEqual(seen2['gemini-4-hydrogen'],plain,'a verified route without a catalog streaming claim never streams');
});
test('an ambiguous paid outcome blocks that model for one rolling day, then a new task may dispatch; the unknown cost stays held',async t=>{
  const store=fixture(t),model='gpt-6.2-astra',catalog=MODEL_CATALOG.filter(m=>m.id===model);let calls=0;
  const first=options(store,catalog,{requestRole:async(task,opts)=>{calls++;const id=await opts.reserve({usd:.01});await opts.onDispatch(id);await opts.onUsage(id,{reportedUsd:null});throw Object.assign(new Error('Timed out after dispatch'),{code:'TIMEOUT'});}});
  await runModelFleet(first);assert.equal(calls,1);
  const held=store.ledger().unknownBillingRequests;assert.ok(held>0);
  const soon=await runModelFleet({...options(store,catalog,{requestRole:async()=>{calls++;}}),evaluationHash:'c'.repeat(64),now:()=>Date.now()+23*3600000});
  assert.equal(calls,1);assert.equal(soon.agents[0].code,'MODEL_RECONCILIATION_REQUIRED');
  const base=options(store,catalog);
  const later=await runModelFleet({...base,evaluationHash:'d'.repeat(64),now:()=>Date.now()+25*3600000,requestRole:async(task,opts)=>{calls++;return base.requestRole(task,opts);}});
  assert.equal(calls,2);assert.equal(later.agents[0].attempted,true);assert.notEqual(later.agents[0].code,'MODEL_RECONCILIATION_REQUIRED');
  assert.equal(store.ledger().unknownBillingRequests,held,'the earlier unknown attempt is never settled or replayed');
  // the same evaluation again, a day later: the original task with the unknown attempt is never re-dispatched
  const replay=await runModelFleet({...options(store,catalog,{requestRole:async()=>{calls++;}}),now:()=>Date.now()+26*3600000});
  assert.equal(calls,2,'no new provider call for the task that holds the unknown attempt');assert.notEqual(replay.agents[0].attempted&&replay.agents[0].code===null,true);
  assert.equal(store.ledger().unknownBillingRequests,held);
});

test('a malformed answer with a known cost gets one corrected retry carrying a fixed host note',async t=>{
  const store=fixture(t),base=options(store),seen=[];
  const bad=model=>Object.assign(new Error('Unexpected top-level key'),{code:'INVALID_ORGANIZATION_CONTRACT'});
  const result=await runModelFleet({...base,requestRole:async(task,opts)=>{
    seen.push({model:opts.model,id:task.id,prior:task.priorFindings||null,stage:task.stage});
    if(opts.model==='gemini-4-hydrogen'&&!task.priorFindings){const id=await opts.reserve({usd:.01});await opts.onDispatch(id);await opts.onUsage(id,{reportedUsd:.0001});throw bad();}
    return base.requestRole(task,opts);}});
  const calls=seen.filter(c=>c.model==='gemini-4-hydrogen'&&['fleet-primary','fleet-primary-repair'].includes(c.stage)); // its own answer, not reviews it does later
  assert.equal(calls.length,2,'exactly one retry');assert.equal(calls[0].prior,null);
  assert.deepEqual(calls[1].prior,[REPAIR_NOTES.INVALID_ORGANIZATION_CONTRACT]);assert.equal(calls[1].stage,'fleet-primary-repair');assert.notEqual(calls[1].id,calls[0].id);
  const row=result.agents.find(a=>a.model==='gemini-4-hydrogen');
  assert.equal(row.primaryValidated,true);assert.deepEqual(row.repairOf,{taskId:calls[0].id,code:'INVALID_ORGANIZATION_CONTRACT'});
  assert.equal(store.getTask(calls[0].id).status,'failed','the rejected attempt stays in the record');
  assert.equal(result.agents.length,3);assert.equal(result.coverage.validContributions,3);
});
test('no retry after an unknown-cost outcome or a non-format failure; a failed retry keeps the original code',async t=>{
  for(const [code,known] of [['TIMEOUT',false],['UPSTREAM_HTTP',true],['MODEL_MISMATCH',true]]){
    const store=fixture(t),base=options(store);let calls=0;
    const result=await runModelFleet({...base,requestRole:async(task,opts)=>{
      if(opts.model!=='gpt-6.2-astra')return base.requestRole(task,opts);
      calls++;const id=await opts.reserve({usd:.01});await opts.onDispatch(id);await opts.onUsage(id,{reportedUsd:known?.0001:null});throw Object.assign(new Error('x'),{code});}});
    assert.equal(calls,1,code+' is never retried');assert.equal(result.agents.find(a=>a.model==='gpt-6.2-astra').repairOf,undefined);
  }
  const store=fixture(t),base=options(store);let calls=0;
  const result=await runModelFleet({...base,requestRole:async(task,opts)=>{
    if(opts.model!=='gpt-6.2-astra')return base.requestRole(task,opts);
    calls++;const id=await opts.reserve({usd:.01});await opts.onDispatch(id);await opts.onUsage(id,{reportedUsd:.0001});
    throw Object.assign(new Error('cut off'),{code:'INVALID_AGENT_OUTPUT'});}});
  const row=result.agents.find(a=>a.model==='gpt-6.2-astra');
  assert.equal(calls,2);assert.equal(row.code,'INVALID_AGENT_OUTPUT');assert.equal(row.repairCode,'INVALID_AGENT_OUTPUT');assert.equal(row.primaryValidated,false);
});

// ---- one retry after a fast gateway rejection; wallet evidence for the holds it leaves ----
const gateway=(status=503,extra={},details={})=>Object.assign(new Error('HTTP '+status),{code:'UPSTREAM_HTTP',status,errorDetails:{httpStatus:status,bodyStatus:'parsed',...details},...extra});
// The adapter's behaviour for a call that was dispatched and then failed: the cost is unknown and the whole hold stays.
async function failAfterDispatch(opts,error,{usd=.01,allowance,before}={}){const id=await opts.reserve({usd,...(allowance?{allowance}:{})});await opts.onDispatch(id);before?.();await opts.onUsage(id,{reportedUsd:null});throw error;}
const only=id=>MODEL_CATALOG.filter(m=>m.id===id);
const reserveOf=id=>{const price=getVerifiedModelPrice(id);return price.contextTokens*price.maxRate/1e6;};
function seedUnknown(store,usd,{id='earlier-unknown',created}={}){
  store.setControl('running');store.enqueue({id,workflowId:'earlier-run',maxAttempts:1});const lease=store.claim('earlier-worker');
  const attempt=store.reserve(id,'earlier-worker',lease.fence,{usd,requestLimit:1,maxUsd:100,hourUsd:100,dayUsd:100,weekUsd:100,monthUsd:100});
  store.dispatch(attempt,'earlier-worker',lease.fence);store.settle(attempt,'earlier-worker',lease.fence,{reportedUsd:null});store.finish(id,'earlier-worker',lease.fence,{status:'failed'});
  if(created!==undefined)store.db.prepare('UPDATE attempts SET created=?,updated=? WHERE id=?').run(created,created,attempt);
  return attempt;
}

test('a fast 503 after dispatch gets exactly one retry as a new task while the first attempt keeps its whole hold',async t=>{
  const store=fixture(t),base=options(store),seen=[],waits=[],model='gemini-4-hydrogen';let insideRetry=null;
  const result=await runModelFleet({...base,gatewayRetryLimit:1,waitImpl:async ms=>{waits.push(ms);seen.push({wait:ms});},requestRole:async(task,opts)=>{
    seen.push({model:opts.model,id:task.id,stage:task.stage});
    if(opts.model===model&&task.stage==='fleet-primary')return failAfterDispatch(opts,gateway(503));
    if(task.stage==='fleet-primary-retry'){const reserve=opts.reserve;opts={...opts,reserve:async value=>{insideRetry=store.ledger(seen.find(c=>c.model===model).id).attempts.map(a=>({state:a.state,reserve:a.reserve_usd,charged:a.charged_usd}));return reserve(value);}};}
    return base.requestRole(task,opts);}});
  const own=seen.filter(c=>c.model===model&&['fleet-primary','fleet-primary-retry','fleet-primary-repair'].includes(c.stage));
  assert.deepEqual(own.map(c=>c.stage),['fleet-primary','fleet-primary-retry']);assert.notEqual(own[0].id,own[1].id);
  assert.equal(waits.length,1);assert.ok(waits[0]>9000&&waits[0]<=10000,'10 s from the rejection when the server names no delay');
  assert.ok(seen.findIndex(c=>c.wait!==undefined)<seen.indexOf(own[1]),'the wait comes before the second call');
  assert.deepEqual(insideRetry,[{state:'unknown',reserve:.01,charged:.01}],'while the retry reserves, the first attempt is unknown at its full reservation');
  const row=result.agents.find(a=>a.model===model);
  assert.equal(row.primaryValidated,true);assert.equal(row.taskId,own[1].id);assert.deepEqual(row.gatewayRetryOf,{taskId:own[0].id,code:'UPSTREAM_HTTP',httpStatus:503});
  assert.equal(store.getTask(own[0].id).status,'failed');assert.equal(store.getTask(own[1].id).stage,'fleet-primary-retry');
  const first=store.ledger(own[0].id),second=store.ledger(own[1].id);
  assert.equal(first.attempts.length,1);assert.equal(first.attempts[0].state,'unknown');assert.equal(first.attempts[0].charged_usd,.01);
  assert.equal(second.attempts.length,1);assert.equal(second.attempts[0].state,'settled');assert.equal(second.attempts[0].charged_usd,.0001);
  const events=store.events(),rejection=events.filter(e=>e.kind==='gateway-rejection'),ambiguous=events.filter(e=>e.kind==='fleet-model-ambiguous-billing');
  assert.equal(rejection.length,1);assert.equal(rejection[0].task_id,own[0].id);
  const {elapsedMs,notBefore,...detail}=rejection[0].detail;
  assert.deepEqual(detail,{attemptId:first.attempts[0].id,model,status:503,bodyStatus:'parsed',retryAfterMs:null,retryable:true});
  assert.ok(elapsedMs>=0&&elapsedMs<15000);assert.ok(notBefore>Date.now()&&notBefore<=Date.now()+10000);
  assert.deepEqual(ambiguous.map(e=>e.detail),[{model,taskId:own[0].id}]);assert.ok(rejection[0].seq<ambiguous[0].seq);
  assert.equal(store.walletWindow(0).rows.find(r=>r.id===first.attempts[0].id).class,'rejected');
  assert.equal(result.agents.length,3);assert.equal(result.coverage.validContributions,3);
  const plain=await runModelFleet({...options(fixture(t)),paidAllowed:false}),switched=await runModelFleet({...options(fixture(t)),paidAllowed:false,gatewayRetryLimit:6});
  assert.equal(plain.planHash,switched.planHash,'the retry switch is not part of the plan binding');
  for(const gatewayRetryLimit of [-1,9,1.5,'1'])await assert.rejects(runModelFleet({...options(fixture(t)),gatewayRetryLimit}),{code:'INVALID_FLEET_LIMIT'});
});
test('the retry waits for Retry-After (at most 65 s) and never follows a slow, billed, non-gateway or probe failure',async t=>{
  const run=async({error,limit=1,catalog=only('gpt-6.2-astra'),slowMs=0,first})=>{
    const store=fixture(t),base=options(store,catalog),waits=[];let calls=0,clock=Date.now();
    const result=await runModelFleet({...base,...(limit===null?{}:{gatewayRetryLimit:limit}),now:()=>clock,waitImpl:async ms=>{waits.push(ms);},requestRole:async(task,opts)=>{
      calls++;if(calls===1&&first)return first(task,opts);
      if(calls===(first?2:1))return failAfterDispatch(opts,error,{before:()=>{clock+=slowMs;}});
      return base.requestRole(task,opts);}});
    return {store,result,waits,calls};
  };
  let made=await run({error:gateway(502,{retryAfterMs:60000},{bodyStatus:'not-json',retryAfterMs:60000})});
  assert.equal(made.calls,2);assert.deepEqual(made.waits,[60000]);assert.equal(made.result.agents[0].primaryValidated,true);
  made=await run({error:gateway(504,{},{bodyStatus:'empty'})});assert.equal(made.calls,2);assert.deepEqual(made.waits,[10000]);
  const never={
    'Retry-After above 65 s':{error:gateway(503,{retryAfterMs:65001})},
    'a 503 that arrived 20 s after dispatch':{error:gateway(503),slowMs:20000},
    'HTTP 500':{error:gateway(500)},'HTTP 429':{error:gateway(429)},'HTTP 400':{error:gateway(400)},
    'a timeout':{error:Object.assign(new Error('x'),{code:'TIMEOUT'})},'a rejected stream':{error:Object.assign(new Error('x'),{code:'STREAM_INVALID_CHOICE'})},
    'a network drop':{error:Object.assign(new Error('x'),{code:'NETWORK_ERROR'})},
    'usage in the error body':{error:gateway(503,{},{billingEvidence:true})},'an unreadable body':{error:gateway(503,{},{bodyStatus:'oversized'})},
    'a status without diagnostics':{error:Object.assign(new Error('x'),{code:'UPSTREAM_HTTP',status:503})},
    'a typed-decision route':{error:gateway(503),catalog:only('drex-v2.0')},
    'the default limit of zero':{error:gateway(503),limit:null},'an explicit limit of zero':{error:gateway(503),limit:0},
  };
  for(const [name,spec] of Object.entries(never)){
    made=await run(spec);assert.equal(made.calls,1,name+' is never retried');assert.deepEqual(made.waits,[],name);
    assert.equal(made.result.agents[0].gatewayRetryOf,undefined);assert.equal(made.result.agents[0].status,'failed');assert.equal(made.store.ledger().requests,1);
    const stored=made.store.events().filter(e=>e.kind==='gateway-rejection');
    assert.equal(stored.length,['Retry-After above 65 s','a typed-decision route','the default limit of zero','an explicit limit of zero'].includes(name)?1:0,name+': only a fast, clean 502/503/504 is recorded as a rejection');
    if(name==='Retry-After above 65 s'){assert.equal(stored[0].detail.retryable,false);assert.equal(stored[0].detail.notBefore,null);assert.equal(stored[0].detail.retryAfterMs,65001);}
  }
  // a format repair is one new call; when that call is rejected by the gateway it is not retried again
  made=await run({error:gateway(503),first:async(task,opts)=>{const id=await opts.reserve({usd:.01});await opts.onDispatch(id);await opts.onUsage(id,{reportedUsd:.0001});throw Object.assign(new Error('cut off'),{code:'INVALID_AGENT_OUTPUT'});}});
  assert.equal(made.calls,2,'the repair call is not retried');assert.deepEqual(made.waits,[]);assert.equal(made.result.agents[0].repairCode,'UPSTREAM_HTTP');
});
test('a retry that fails again leaves two full holds and no third call; reruns never replay, and a crash before the retry performs it once',async t=>{
  const store=fixture(t),base=options(store,only('gpt-6.2-astra'));let calls=0,waits=0;
  const failing={...base,gatewayRetryLimit:1,waitImpl:async()=>{waits++;},requestRole:async(task,opts)=>{calls++;return failAfterDispatch(opts,gateway(503));}};
  const first=await runModelFleet(failing),row=first.agents[0];
  assert.equal(calls,2);assert.equal(waits,1);assert.equal(row.status,'failed');assert.equal(row.code,'UPSTREAM_HTTP');assert.equal(row.retryCode,'UPSTREAM_HTTP');assert.equal(row.repairCode,undefined);assert.equal(row.gatewayRetryOf,undefined);
  const ledger=store.ledger();assert.equal(ledger.requests,2);assert.equal(ledger.unknownBillingRequests,2);assert.equal(ledger.reservedUsd,.02);
  assert.equal(store.events().filter(e=>e.kind==='fleet-model-ambiguous-billing').length,2);assert.equal(store.events().filter(e=>e.kind==='gateway-rejection').length,2);
  assert.equal(new Set(ledger.attempts.map(a=>a.task_id)).size,2,'no task is dispatched twice');
  const again=await runModelFleet(failing);
  assert.equal(calls,2);assert.equal(waits,1,'a stored retry is reused without waiting');assert.equal(again.agents[0].taskId,row.taskId);assert.equal(again.agents[0].status,'failed');
  assert.equal(again.agents[0].retryCode,'DISPATCHED_OUTCOME_NOT_REPLAYED');assert.equal(JSON.stringify(store.ledger().attempts),JSON.stringify(ledger.attempts));
  const blocked=await runModelFleet({...failing,evaluationHash:'c'.repeat(64)});assert.equal(calls,2);assert.equal(blocked.agents[0].code,'MODEL_RECONCILIATION_REQUIRED');
  // crash between the failure and the retry: the stored rejection event carries the decision across the restart
  const other=fixture(t),otherBase=options(other,only('gpt-6.2-astra'));let sent=0;
  const requestRole=async(task,opts)=>{sent++;return sent===1?failAfterDispatch(opts,gateway(503)):otherBase.requestRole(task,opts);};
  const crashed=await runModelFleet({...otherBase,gatewayRetryLimit:1,requestRole,waitImpl:async()=>{throw new Error('process stopped');}});
  assert.equal(sent,1);assert.equal(crashed.agents[0].status,'failed');assert.equal(crashed.agents[0].retryCode,'CANCELLED');
  const resumed=await runModelFleet({...otherBase,gatewayRetryLimit:1,requestRole,waitImpl:async()=>{}});
  assert.equal(sent,2,'the retry is performed exactly once after the restart');assert.equal(resumed.agents[0].primaryValidated,true);assert.equal(resumed.agents[0].gatewayRetryOf.httpStatus,503);
  const settled=await runModelFleet({...otherBase,gatewayRetryLimit:1,requestRole,waitImpl:async()=>{throw new Error('no wait for a stored retry');}});
  assert.equal(sent,2);assert.equal(settled.agents[0].primaryValidated,true);assert.equal(settled.agents[0].reused,true);assert.equal(other.ledger().requests,2);
});
test('a retry that the caps cannot hold next to the first reservation is not sent',async t=>{
  const store=fixture(t),model='gpt-6.2-astra',usd=reserveOf(model),base=options(store,only(model));let calls=0;
  const result=await runModelFleet({...base,gatewayRetryLimit:1,limits:{maxUsd:usd*1.5},waitImpl:async()=>{},requestRole:async(task,opts)=>{calls++;return failAfterDispatch(opts,gateway(503),{usd});}});
  assert.equal(calls,1);assert.equal(result.agents[0].status,'failed');assert.equal(result.agents[0].code,'UPSTREAM_HTTP');assert.equal(result.agents[0].retryCode,'BUDGET_LIMIT');
  assert.equal(store.ledger().requests,1);assert.equal(store.ledger().reservedUsd,usd);assert.equal(store.listTasks().length,1,'the refused retry never became a task');
});
test('a free route is retried at zero dollars with both allowance holds present',async t=>{
  const store=fixture(t),model='free/gpt-6-luna',base=options(store,only(model));let calls=0,during=null;
  const result=await runModelFleet({...base,gatewayRetryLimit:1,waitImpl:async()=>{},requestRole:async(task,opts)=>{
    if(++calls===1)return failAfterDispatch(opts,gateway(503),{usd:0,allowance:freeHold(opts.model)});
    const reserve=opts.reserve;return base.requestRole(task,{...opts,reserve:async value=>{const id=await reserve(value);during=store.allowanceLedger().attempts.map(a=>[a.state,a.charged_units]);return id;}});}});
  const units=textAllowanceReservationUnits(model,8000);
  assert.equal(calls,2);assert.equal(result.agents[0].primaryValidated,true);assert.equal(store.ledger().reservedUsd,0);
  assert.deepEqual(during,[['unknown',units],['reserved',units]]);
  assert.deepEqual(store.allowanceLedger().attempts.map(a=>[a.state,a.charged_units]),[['unknown',units],['settled',0]]);
});
test('a rejected closing review is retried once, and the limit bounds primary and closing retries together',async t=>{
  const run=async(limit,failPrimary)=>{
    const store=fixture(t),base=options(store),seen=[];let closingFailed=false;
    const result=await runModelFleet({...base,gatewayRetryLimit:limit,waitImpl:async()=>{},requestRole:async(task,opts)=>{
      seen.push({model:opts.model,stage:task.stage,id:task.id,review:task.constraints.reviewTaskId});
      if(failPrimary&&task.stage==='fleet-primary'&&opts.model==='gemini-4-hydrogen')return failAfterDispatch(opts,gateway(503));
      if(task.stage==='fleet-closing-review'&&!closingFailed){closingFailed=true;return failAfterDispatch(opts,gateway(503));}
      return base.requestRole(task,opts);}});
    return {store,result,seen};
  };
  let made=await run(2,false);
  const closing=made.seen.filter(c=>c.stage.startsWith('fleet-closing-review'));
  assert.deepEqual(closing.slice(0,2).map(c=>c.stage),['fleet-closing-review','fleet-closing-review-retry']);
  assert.equal(closing[0].model,closing[1].model);assert.equal(closing[0].review,closing[1].review);assert.notEqual(closing[0].id,closing[1].id);
  assert.equal(made.result.coverage.independentlyReviewed,3);
  const retried=made.result.closingReviews.find(r=>r.gatewayRetryOf);assert.deepEqual(retried.gatewayRetryOf,{taskId:closing[0].id,code:'UPSTREAM_HTTP',httpStatus:503});
  assert.equal(made.result.agents.find(a=>a.taskId===closing[0].review).reviewTaskId,closing[1].id);
  made=await run(1,true);
  assert.equal(made.seen.filter(c=>c.stage==='fleet-primary-retry').length,1);assert.equal(made.seen.filter(c=>c.stage==='fleet-closing-review-retry').length,0,'the one allowed retry was used by the primary');
  assert.equal(made.result.closingReviews.find(r=>r.status==='failed').retryCode,undefined);
});

test('a budget refusal asks the wallet hook before any task exists; lowered holds admit the model in place',async t=>{
  const store=fixture(t),model='gpt-6.2-astra',base=options(store,only(model)),hold=seedUnknown(store,2.9),asked=[];
  const lower=()=>store.db.prepare('UPDATE attempts SET charged_usd=? WHERE id=?').run(.001,hold);
  const result=await runModelFleet({...base,reconcileHolds:async request=>{asked.push({...request,tasks:store.listTasks().length});lower();return {status:'reconciled',code:null,lowered:1,read:true};}});
  assert.equal(asked.length,1);assert.equal(asked[0].reason,'budget-refusal');assert.equal(asked[0].tasks,1,'only the earlier task exists: nothing was enqueued or claimed');
  assert.ok(Number.isFinite(asked[0].notAfter)&&asked[0].notAfter>Date.now());assert.ok(asked[0].signal instanceof AbortSignal);
  assert.equal(result.agents[0].primaryValidated,true);assert.equal(result.agents[0].code,null);assert.equal(result.agents[0].deferred,undefined);
  // nothing lowered: the row is refused exactly as today
  const other=fixture(t);seedUnknown(other,2.9);let calls=0,hooks=0;
  const refused=await runModelFleet({...options(other,only(model)),requestRole:async()=>{calls++;},reconcileHolds:async()=>{hooks++;return {status:'nothing',code:null,lowered:0,read:false};}});
  const today=await runModelFleet({...options(other,only(model)),evaluationHash:'c'.repeat(64),requestRole:async()=>{calls++;}});
  assert.equal(calls,0);assert.equal(hooks,1,'asked once, on the refusal');
  for(const report of [refused,today]){assert.equal(report.agents[0].code,'BUDGET_LIMIT');assert.equal(report.agents[0].deferred,true);assert.equal(report.agents[0].attempted,false);}
  assert.equal(other.listTasks().length,1);
  for(const reconcileHolds of [true,'hook',{}])await assert.rejects(runModelFleet({...options(fixture(t)),reconcileHolds}),{code:'INVALID_FLEET_INPUT'});
});
test('the wallet is read for at most three budget refusals per run, never for a zero-dollar reservation, and a throwing hook changes nothing',async t=>{
  const paid=MODEL_CATALOG.filter(m=>['gpt-6.2-astra','gemini-4-hydrogen','claude-opus-5.5','claude-fable-5.2','gemini-4-argon','deepseek-v4-pro'].includes(m.id));
  const store=fixture(t);seedUnknown(store,2.99);const reasons=[];let calls=0;
  const result=await runModelFleet({...options(store,paid),requestRole:async()=>{calls++;},reconcileHolds:async request=>{reasons.push(request.reason);return {status:'refused',code:'NOT_STABLE',lowered:0,read:true};}});
  assert.equal(calls,0);assert.ok(result.agents.every(a=>a.code==='BUDGET_LIMIT'));
  assert.deepEqual(reasons,['budget-refusal','budget-refusal','budget-refusal','second-pass']);
  const quiet=fixture(t);seedUnknown(quiet,2.99);const unread=[];
  await runModelFleet({...options(quiet,paid),requestRole:async()=>{calls++;},reconcileHolds:async request=>{unread.push(request.reason);return {status:'refused',code:'NOT_YET_ELIGIBLE',lowered:0,read:false};}});
  assert.equal(unread.filter(r=>r==='budget-refusal').length,6,'refusals decided without a wallet read do not use up the three reads');
  const free=fixture(t);seedUnknown(free,3.5);let hooks=0;
  const zero=await runModelFleet({...options(free,only('free/gpt-6-luna')),requestRole:async()=>{calls++;},reconcileHolds:async()=>{hooks++;return {status:'nothing',lowered:0,read:false};}});
  assert.equal(zero.agents[0].code,'BUDGET_LIMIT');assert.equal(hooks,0,'a zero-dollar reservation never asks the wallet');
  const broken=fixture(t);seedUnknown(broken,2.99);
  const thrown=await runModelFleet({...options(broken,only('gpt-6.2-astra')),requestRole:async()=>{calls++;},reconcileHolds:async()=>{throw new Error('hook failed');}});
  assert.equal(thrown.agents[0].code,'BUDGET_LIMIT');assert.equal(calls,0);
});
test('second pass: rows refused on budget are dispatched once before the CEO after the wallet lowers a hold',async t=>{
  const store=fixture(t),base=options(store),hold=seedUnknown(store,2.9),order=[],reasons=[];let ceoContext=null;
  const result=await runModelFleet({...base,requestRole:async(task,opts)=>{if(task.stage==='fleet-primary')order.push(opts.model);if(task.role==='ceo'&&task.stage==='fleet-primary')ceoContext=opts.context;return base.requestRole(task,opts);},
    reconcileHolds:async request=>{reasons.push(request.reason);if(request.reason!=='second-pass')return {status:'refused',code:'NO_POSITIVE_CONTROL',lowered:0,read:false};
      store.db.prepare('UPDATE attempts SET charged_usd=? WHERE id=?').run(.001,hold);return {status:'reconciled',code:null,lowered:1,read:true};}});
  assert.deepEqual(reasons,['budget-refusal','budget-refusal','second-pass']);
  assert.deepEqual(order,['gemini-4-hydrogen','gpt-6.2-astra','claude-opus-5.5'],'each refused row is dispatched once, and the CEO still runs last');
  assert.deepEqual(ceoContext.specialistResults.filter(r=>r.role!=='ceo').map(r=>[r.model,r.status]),[['gemini-4-hydrogen','complete'],['gpt-6.2-astra','complete']]);
  assert.equal(result.coverage.validContributions,3);assert.ok(result.agents.every(a=>a.code===null&&a.deferred===undefined));assert.equal(result.agents.at(-1).role,'ceo');
  const none=fixture(t);seedUnknown(none,2.9);let calls=0;
  const plain=await runModelFleet({...options(none),requestRole:async()=>{calls++;}});
  assert.equal(calls,0);assert.ok(plain.agents.every(a=>a.code==='BUDGET_LIMIT'),'without the hook there is no second pass');
});
test('a hold lowered by wallet evidence to at most one cent lifts the model block; a larger or untouched hold does not',async t=>{
  assert.equal(AMBIGUOUS_BILLING_CLEAR_USD,.01);
  const store=fixture(t),model='gpt-6.2-astra',catalog=only(model);let calls=0;
  await runModelFleet(options(store,catalog,{requestRole:async(task,opts)=>{calls++;return failAfterDispatch(opts,Object.assign(new Error('Timed out after dispatch'),{code:'TIMEOUT'}),{usd:1});}}));
  const hold=store.ledger().attempts[0];assert.equal(hold.state,'unknown');assert.equal(hold.charged_usd,1);
  const base=options(store,catalog),attemptWith=async(charged,evaluation)=>{
    if(charged!==null)store.db.prepare('UPDATE attempts SET charged_usd=? WHERE id=?').run(charged,hold.id);
    return (await runModelFleet({...base,evaluationHash:evaluation.repeat(64),requestRole:async(task,opts)=>{calls++;return base.requestRole(task,opts);}})).agents[0];};
  assert.equal((await attemptWith(null,'1')).code,'MODEL_RECONCILIATION_REQUIRED','not lowered');
  assert.equal((await attemptWith(.02,'2')).code,'MODEL_RECONCILIATION_REQUIRED','a bound above one cent keeps the block');
  assert.equal((await attemptWith(.010001,'3')).code,'MODEL_RECONCILIATION_REQUIRED');assert.equal(calls,1);
  const cleared=await attemptWith(.0015,'4');
  assert.equal(calls,2);assert.equal(cleared.attempted,true);assert.equal(cleared.primaryValidated,true);
  assert.equal(store.ledger().attempts.find(a=>a.id===hold.id).state,'unknown');assert.throws(()=>store.retryFailed(hold.task_id,{operatorId:'operator',evidence:'retry'}),{code:'UNKNOWN_BILLING'});
  // a hold that was never above one cent was not lowered by evidence and keeps its block
  const small=fixture(t);await runModelFleet(options(small,catalog,{requestRole:async(task,opts)=>failAfterDispatch(opts,Object.assign(new Error('x'),{code:'TIMEOUT'}),{usd:.005})}));
  const still=await runModelFleet({...options(small,catalog),evaluationHash:'5'.repeat(64),requestRole:async()=>{calls++;}});
  assert.equal(still.agents[0].code,'MODEL_RECONCILIATION_REQUIRED');assert.equal(calls,2);
});
// The 11-29 roster in miniature, on a real ledger with a simulated provider wallet. The same five paid calls fail as in
// run 46216623569 (four fast 503s and one rejected stream that was in fact billed 1506 micro-dollars), the rest cost cents,
// and $0.743011 from the day before is still held.
function replay(t,{features}){
  const store=fixture(t);let clock=Date.now(),trueSpend=0,reads=0,calls=0,maxDay=0;store.now=()=>clock;
  const older=seedUnknown(store,.743011,{created:clock-20*3600000});
  const roster=MODEL_CATALOG.filter(m=>['claude-fable-5.2','claude-sonnet-5.5','deepseek-v4-flash','deepseek-v4-pro','deepseek-v4.1-flash','gemini-3.8-flash','gemini-4-argon','gemini-4-hydrogen','gpt-6.2-astra','grok-4.7','claude-opus-5.5'].includes(m.id));
  const script=new Map([['claude-fable-5.2','503'],['claude-sonnet-5.5','503'],['gemini-4-hydrogen','503'],['grok-4.7','503'],['gemini-3.8-flash','stream']]);
  const wallet={read:async()=>{reads++;return {keyRef:'00112233445566aa',keySpent:1541690+trueSpend,keyReserved:0,balance:52285283-trueSpend,reserved:0,readAt:clock};},wait:async ms=>{clock+=ms;}};
  const runCharged=()=>store.ledger().attempts.filter(a=>a.id!==older).reduce((sum,a)=>sum+a.charged_usd,0);
  const dayCharged=()=>store.ledger().attempts.filter(a=>a.created>=clock-86400000).reduce((sum,a)=>sum+a.charged_usd,0);
  const checkpoint=async event=>{
    assert.ok(Math.round(runCharged()*1e6)>=trueSpend,`at ${event.phase}: the ledger holds ${runCharged()} for a real spend of ${trueSpend/1e6}`);
    maxDay=Math.max(maxDay,dayCharged());assert.ok(dayCharged()<=3+1e-9,'the rolling-day charge never passes the cap');
  };
  const requestRole=async(task,opts)=>{
    calls++;const usd=reserveOf(opts.model),plan=task.stage==='fleet-primary'?script.get(opts.model):null,id=await opts.reserve({usd});await opts.onDispatch(id);
    if(plan)script.delete(opts.model);
    if(plan==='503'){clock+=5500;await opts.onUsage(id,{reportedUsd:null});throw gateway(503);}
    if(plan==='stream'){clock+=8300;trueSpend+=1506;await opts.onUsage(id,{reportedUsd:null});throw Object.assign(new Error('The stream ended with an invalid choice'),{code:'STREAM_INVALID_CHOICE'});}
    const cost=600+100*(calls%40);clock+=9000;trueSpend+=cost;await opts.onUsage(id,{reportedUsd:cost/1e6});
    return {...response(task,opts),execution:{requestedModel:opts.model,returnedModel:opts.model,reportedUsd:cost/1e6}};
  };
  const run=async evaluation=>{
    const session=features?await openWalletWindow({store,read:wallet.read,wait:wallet.wait,checkpoint}):null;
    const report=await runModelFleet({...options(store,roster),evaluationHash:evaluation.repeat(64),now:()=>clock,requestRole,checkpoint,
      verifyModels:async()=>({ids:roster.map(m=>m.id),checkedAt:new Date(clock).toISOString()}),waitImpl:async ms=>{clock+=ms;},
      scheduleHeartbeat:()=>'replay-heartbeat',cancelHeartbeat:()=>{},
      ...(features?{gatewayRetryLimit:6,reconcileHolds:request=>session.reconcile(request)}:{})});
    clock+=17*60000; // the image phase and its review follow the text phase
    const closed=session?await session.close():null;
    return {report,session,closed};
  };
  return {store,run,older,runCharged,dayCharged,state:()=>({clock,trueSpend,reads,calls,maxDay})};
}
test('11-29 replay without the changes: holds from failed calls use up the day and paid models are refused unseen',async t=>{
  const made=replay(t,{features:false}),{report}=await made.run('a');
  const refused=report.agents.filter(a=>a.code==='BUDGET_LIMIT').map(a=>a.model);
  assert.deepEqual(refused,['gpt-6.2-astra','claude-opus-5.5']);
  assert.ok(made.dayCharged()>2.7,'about $2.8 is charged for a real spend of '+made.state().trueSpend/1e6);assert.ok(made.state().trueSpend<20000);
});
test('11-29 replay with one retry and wallet evidence: no model is refused on budget and the ledger never falls below real spend',async t=>{
  const made=replay(t,{features:true}),{store}=made,{report,session,closed}=await made.run('a');
  assert.deepEqual(report.agents.filter(a=>a.code==='BUDGET_LIMIT'||a.retryCode).map(a=>a.model),[]);
  assert.deepEqual(report.agents.filter(a=>!a.primaryValidated).map(a=>[a.model,a.code]),[['gemini-3.8-flash','STREAM_INVALID_CHOICE']]);
  assert.deepEqual(report.agents.filter(a=>a.gatewayRetryOf).map(a=>a.model).sort(),['claude-fable-5.2','claude-sonnet-5.5','gemini-4-hydrogen','grok-4.7']);
  assert.equal(report.agents.at(-1).role,'ceo');assert.equal(report.agents.at(-1).primaryValidated,true);
  assert.equal(closed.status,'reconciled');
  const summary=session.summary();assert.equal(summary.status,'ok');assert.equal(summary.reconciliations,2,'once when gpt-6.2-astra was about to be refused and once at the end');
  assert.deepEqual(summary.refusedCodes,[]);assert.equal(summary.lastBoundUsd,.001507);
  const holds=store.ledger().attempts.filter(a=>a.state==='unknown'&&a.id!==made.older);
  assert.equal(holds.length,5);for(const hold of holds)assert.equal(hold.charged_usd,.001507,'every hold of the run is bounded by the one cost the wallet cannot attribute');
  assert.equal(store.ledger().attempts.find(a=>a.id===made.older).charged_usd,.743011,'the hold from the day before has no before/after reading and stays');
  assert.equal(store.events().filter(e=>e.kind==='hold-reconciled').length,3+5);
  const after=made.state();assert.ok(after.trueSpend<40000,'real spend is cents');assert.ok(after.maxDay<3);assert.ok(made.dayCharged()<.743011+.05);
  assert.ok(Math.round(made.runCharged()*1e6)>=after.trueSpend);assert.equal(after.reads,1+2+2);
  // the same day's roster again: the five models are no longer blocked and everything fits under the caps
  const again=await made.run('c');
  assert.deepEqual(again.report.agents.filter(a=>!a.primaryValidated||a.code).map(a=>[a.model,a.code]),[]);
  assert.equal(again.report.coverage.validContributions,11);assert.ok(made.state().maxDay<3);assert.ok(made.dayCharged()<.743011+.1);
  assert.equal(again.closed.status,'nothing');assert.equal(store.events().some(e=>e.kind==='fleet-wallet-drift'),false);
  assert.ok(Math.round(made.runCharged()*1e6)>=made.state().trueSpend);
});
