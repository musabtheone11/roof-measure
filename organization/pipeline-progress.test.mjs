import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPipelineProgress,reconcilePipelineProgress,publishPipelineProgress,watchPipelineProgress,PIPELINE_CYCLE_STEP,PIPELINE_JOB} from './pipeline-progress.mjs';

const sourceRevision='a'.repeat(40),now=()=>Date.parse('2026-11-28T12:02:00Z');
const env={GITHUB_REPOSITORY:'owner/roof',GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:'b'.repeat(40),GITHUB_TOKEN:'synthetic-test-token'};
const run={id:123,run_attempt:1,head_sha:env.GITHUB_SHA,path:'.github/workflows/roof-cloud.yml',run_started_at:'2026-11-28T12:00:00Z',status:'in_progress'};
const jobs=[{name:PIPELINE_JOB,status:'in_progress',conclusion:null,steps:[{name:PIPELINE_CYCLE_STEP,status:'in_progress'}]},
 {name:'observe-pipeline',status:'in_progress',steps:[{name:'PRIVATE-untrusted-text',status:'in_progress'}]}];
const cycle={schemaVersion:1,sourceRevision,executionProfile:'deterministic-monitoring',metrics:{attempted:12,generatedCustomerPDFs:12,diagnosticPasses:6,traceFailures:0},pdfReview:{checked:12,failed:0}};
const build=extra=>buildPipelineProgress({run,jobs,sourceRevision,env,now,...extra});

test('live grouped steps do not invent report counts or independent station completion',()=>{
 const p=build();assert.equal(p.status,'running');assert.equal(p.final,false);assert.equal(p.run.id,'123');assert.equal(p.sourceRevision,sourceRevision);
 assert.equal(p.stages[0].status,'running');assert.equal(p.stages[0].code,'STEP_GROUPED');
 for(const s of p.stages.slice(0,3)){assert.equal(s.completed,null);assert.equal(s.total,null);}
 for(const s of p.stages.slice(3)){assert.equal(s.status,'skipped');assert.equal(s.code,'NO_AUTOMATIC_CODE_CHANGE');}
 assert.doesNotMatch(JSON.stringify(p),/PRIVATE|synthetic-test-token|APINEX|account|remainingUnits/);
});
test('final artifact supplies counts and numeric failures remain visible without model or release claims',()=>{
 const p=build({cycle,jobs:[{...jobs[0],status:'completed',conclusion:'success'}],artifactAvailable:true});
 assert.equal(p.final,true);assert.equal(p.status,'complete');assert.equal(p.stages[0].completed,12);assert.equal(p.stages[0].total,12);
 assert.equal(p.stages[1].status,'failed');assert.equal(p.stages[1].code,'DIAGNOSTIC_REVIEW_REQUIRED');
 assert.equal(p.stages[2].status,'skipped');assert.equal(p.stages[2].completed,0);assert.equal(p.stages[2].code,'DETERMINISTIC_MONITOR_NO_INFERENCE');
 assert.equal(p.reportArtifact.available,true);assert.equal(p.productionReleaseApproved,false);assert.equal(p.fieldAccuracyValidated,false);
});
test('a full 100-report batch is accepted; 101 is not',()=>{
 const done=[{...jobs[0],status:'completed',conclusion:'success'}];
 const big=n=>({...cycle,metrics:{...cycle.metrics,attempted:n,generatedCustomerPDFs:n,diagnosticPasses:Math.floor(n/2)},pdfReview:{checked:n,failed:0}});
 const p=build({cycle:big(100),jobs:done,artifactAvailable:true});assert.equal(p.stages[0].completed,100);assert.equal(p.stages[0].total,100);
 assert.throws(()=>build({cycle:big(101),jobs:done,artifactAvailable:true}),{code:'PIPELINE_COUNTS_INVALID'});
});
test('real cross-family review and advisory author output are counted separately from implemented fixes',()=>{
 const c={...cycle,executionProfile:'allowance-work',caseWork:{counts:{workItems:2,independentlyReviewed:1},workItems:[{author:{primaryValidated:true}},{author:{primaryValidated:false}}]}};
 const p=build({cycle:c});assert.equal(p.stages[2].completed,1);assert.equal(p.stages[2].total,2);assert.equal(p.stages[2].status,'waiting');
 assert.equal(p.stages[3].completed,1);assert.equal(p.stages[3].code,'ADVISORY_PROPOSALS_ONLY');assert.equal(p.stages[4].status,'skipped');assert.equal(p.stages[5].status,'skipped');
});
test('step success without the completed artifact does not imply successful measurement or PDF checks',()=>{
 const p=build({jobs:[{...jobs[0],status:'completed',conclusion:'success',steps:[{name:PIPELINE_CYCLE_STEP,status:'completed',conclusion:'success'}]}]});
 assert.equal(p.status,'complete');assert.equal(p.stages[0].completed,null);assert.equal(p.stages[0].status,'unknown');assert.equal(p.stages[1].status,'unknown');assert.equal(p.final,false);
});
test('mismatched run, source, future clock, inconsistent counts and duplicate generation jobs fail closed',()=>{
 for(const change of [{run:{...run,head_sha:'c'.repeat(40)}},{run:{...run,run_attempt:2}},{run:{...run,path:'.github/workflows/other.yml'}},{run:{...run,run_started_at:'2026-12-01T00:00:00Z'}},{cycle:{...cycle,sourceRevision:'d'.repeat(40)}},{cycle:{...cycle,metrics:{...cycle.metrics,diagnosticPasses:13}}},{jobs:[jobs[0],jobs[0]]}])assert.throws(()=>build(change));
});
test('CAS reconciliation fences final counts, old executions, wrong source, and regressing timestamps',()=>{
 const first=reconcilePipelineProgress(null,build());assert.equal(first.heartbeatSequence,1);
 const final=reconcilePipelineProgress(first,build({cycle}));assert.equal(final.heartbeatSequence,2);
 assert.equal(reconcilePipelineProgress(final,build()),null);
 assert.equal(reconcilePipelineProgress(final,{...build(),generatedAt:'2026-11-28T12:01:00Z'}),null);
 assert.throws(()=>reconcilePipelineProgress(first,{...build(),sourceRevision:'e'.repeat(40)}),/source/);
 const newer={...first,run:{...first.run,id:'124',startedAt:'2026-11-28T12:01:00Z'}};
 assert.equal(reconcilePipelineProgress(newer,build()),null);
 assert.equal(reconcilePipelineProgress(first,{...build(),run:{...first.run,id:'124'}}),null);
 const changed={...cycle,metrics:{...cycle.metrics,diagnosticPasses:7}};
 assert.throws(()=>reconcilePipelineProgress(final,build({cycle:changed})),/immutable/);
});
test('review-existing preserves retained PDF provenance and never claims new generation or fresh numerical checks',()=>{
 const retained={...cycle,executionMode:'review-existing',baseline:{runId:'122',sourceRevision:'c'.repeat(40)},
  followup:{visionTaskId:'new-vision',ceoTaskId:'new-ceo'},fleet:{agents:[{taskId:'new-ceo',primaryValidated:true}],designReview:{taskId:'new-vision',reviewCompleted:true}}};
 const p=build({cycle:retained});assert.equal(p.evaluation.generatedCustomerPDFs,0);assert.equal(p.evaluation.retainedCustomerPDFs,12);
 assert.equal(p.evaluation.evidenceMode,'retained-baseline');assert.equal(p.stages[0].completed,0);assert.equal(p.stages[0].status,'skipped');
 assert.equal(p.stages[1].completed,0);assert.equal(p.stages[1].code,'RETAINED_BASELINE_NOT_RECHECKED');assert.equal(p.stages[2].completed,2);
});
test('separate stateless monitor workflow requires an exact allowlisted execution path',()=>{
 const e={...env,ROOF_PIPELINE_WORKFLOW:'roof-monitor.yml'},r={...run,path:'.github/workflows/roof-monitor.yml'};
 const p=build({env:e,run:r});assert.equal(p.workflow,'roof-monitor.yml');
 assert.throws(()=>build({env:e}),/match/);assert.throws(()=>build({env:{...env,ROOF_PIPELINE_WORKFLOW:'unreviewed.yml'}}),/reviewed/);
 const prior={...reconcilePipelineProgress(null,build()),run:{id:'122',attempt:1,startedAt:'2026-11-28T11:00:00Z'}};
 assert.equal(reconcilePipelineProgress(prior,p).workflow,'roof-monitor.yml');
});

function api({job=jobs[0],old=null,conflict=false}={}){
 const requests=[];let puts=0,current=old;
 const file=value=>({type:'file',encoding:'base64',sha:'f'.repeat(40),content:Buffer.from(JSON.stringify(value)).toString('base64')});
 const fetchImpl=async(url,options={})=>{
  const path=url.replace('https://api.github.com/repos/owner/roof','');requests.push({path,method:options.method||'GET',body:options.body?JSON.parse(options.body):null});
  const response=(status,value)=>({ok:status>=200&&status<300,status,text:async()=>JSON.stringify(value)});
  if(path.endsWith('/jobs?per_page=100'))return response(200,{total_count:2,jobs:[job,jobs[1]]});
  if(path==='/actions/runs/123/attempts/1')return response(200,run);
  if(path.startsWith('/git/ref/heads/'))return response(200,{ref:'refs/heads/roof-cloud-status'});
  if(path.startsWith('/contents/latest-pipeline.json?'))return current?response(200,file(current)):response(404,{});
  if(path==='/contents/latest-pipeline.json'&&options.method==='PUT'){
   puts++;if(conflict&&puts===1){current=reconcilePipelineProgress(current,build({cycle}));return response(409,{});}
   current=JSON.parse(Buffer.from(JSON.parse(options.body).content,'base64'));return response(200,{commit:{sha:'c'.repeat(40)}});
  }
  throw new Error('Unexpected request '+path);
 };
 return {requests,fetchImpl,get current(){return current;},get puts(){return puts;}};
}
test('publisher uses only allowlisted Actions metadata and CAS writes only its isolated journal',async()=>{
 const mock=api();const r=await publishPipelineProgress({sourceRevision,env,fetchImpl:mock.fetchImpl,now});
 assert.equal(r.published,true);assert.equal(mock.current.heartbeatSequence,1);assert.equal(mock.puts,1);
 const write=mock.requests.find(r=>r.method==='PUT');assert.equal(write.path,'/contents/latest-pipeline.json');assert.equal(write.body.branch,'roof-cloud-status');assert.equal(write.body.force,undefined);
 assert.ok(mock.requests.every(r=>!r.path.includes('latest-work')&&!r.path.includes('latest-status')&&!r.path.includes('subscription')));
});
test('CAS conflict rechecks and preserves concurrent final counts instead of overwriting them',async()=>{
 const mock=api({conflict:true});const r=await publishPipelineProgress({sourceRevision,env,fetchImpl:mock.fetchImpl,now});
 assert.equal(r.published,false);assert.equal(mock.puts,1);assert.equal(mock.current.final,true);assert.equal(mock.current.stages[0].completed,12);
});
test('observer ignores its own running job and exits when generation is terminal',async()=>{
 const mock=api({job:{...jobs[0],status:'completed',conclusion:'success'}});let waits=0;
 const r=await watchPipelineProgress({sourceRevision,env,fetchImpl:mock.fetchImpl,now,waitImpl:async()=>{waits++;},runtimeMs:60000});
 assert.equal(r.heartbeats,1);assert.equal(r.status,'complete');assert.equal(waits,0);
});
test('observer runtime and polling are bounded, including no work after deadline',async()=>{
 let calls=0;const mock=api();let time=now();const r=await watchPipelineProgress({sourceRevision,env,fetchImpl:mock.fetchImpl,now:()=>time,waitImpl:async ms=>{calls++;time+=ms;},runtimeMs:90001});
 assert.equal(r.status,'observer-deadline');assert.equal(r.heartbeats,3);assert.equal(calls,2);
 for(const options of [{runtimeMs:90*60000},{intervalMs:1000},{intervalMs:60001}])await assert.rejects(watchPipelineProgress({sourceRevision,env,...options}),/Observer interval/);
});
