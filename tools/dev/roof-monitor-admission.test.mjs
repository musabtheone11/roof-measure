import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {evaluateMonitorAdmission,validateMonitorJournal,writeMonitorAdmission,batchSize,MONITOR_JOURNAL_URL,COMPLETE_COOLDOWN_MS,FAILED_COOLDOWN_MS,MAX_BATCH} from './roof-monitor-admission.mjs';

const time=Date.parse('2026-11-28T12:30:00Z'),now=()=>time;
const env={GITHUB_REPOSITORY:'musabtheone11/roof-measure',GITHUB_ACTIONS:'true',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'schedule',GITHUB_TOKEN:'synthetic-do-not-print'};
function journal({age=30*60000,count=30,pipelineResult='success'}={}){
 const runId='46167099557',url=`https://github.com/${env.GITHUB_REPOSITORY}/actions/runs/${runId}`;
 return {schemaVersion:1,repository:env.GITHUB_REPOSITORY,workflow:'roof-monitor.yml',executionProfile:'deterministic-monitoring',generatedAt:new Date(time-60000).toISOString(),sourceRevision:'a'.repeat(40),
  run:{id:runId,attempt:1,url,startedAt:new Date(time-age).toISOString(),pipelineResult},
  reportArtifact:{name:`roof-cloud-reports-${runId}-1`,available:true,url:url+'#artifacts'},
  evaluation:{status:'review-required',attempted:count,diagnosticPasses:4,traceFailures:0,generatedCustomerPDFs:count,pdfChecked:count,pdfFailed:0,browserResult:'success',productionReleaseApproved:false,fieldAccuracyValidated:false},
  modelRequests:0,productionReleaseApproved:false,fieldAccuracyValidated:false,scope:'Generated synthetic monitoring only'};
}
function reply(data,status=200){return {ok:status>=200&&status<300,status,text:async()=>JSON.stringify(data)};}
function envelope(data){return {type:'file',encoding:'base64',sha:'b'.repeat(40),content:Buffer.from(JSON.stringify(data)).toString('base64')};}
async function check(data,options={}){return evaluateMonitorAdmission({env,now,fetchImpl:async()=>reply(envelope(data)),...options});}

test('complete batches of any recorded size wait20minutes from actual start',async()=>{
 for(const count of [12,30,100]){
  const pending=await check(journal({count,age:COMPLETE_COOLDOWN_MS-1}));assert.equal(pending.run,false);assert.equal(pending.reason,'MONITOR_COMPLETE_COOLDOWN');
  const due=await check(journal({count,age:COMPLETE_COOLDOWN_MS}));assert.equal(due.run,true);assert.equal(due.reason,'MONITOR_BATCH_DUE');assert.equal(due.cooldownMs,20*60000);assert.equal(due.count,34);
 }
 const old=journal({age:5*86400000});old.generatedAt=new Date(time-1000).toISOString();assert.equal((await check(old)).run,true,'A late publisher must not reset the actual batch start');
 const legacy=journal({count:12});legacy.workflow='roof-cloud.yml';assert.equal((await check(legacy)).run,true);
});
test('batches are sized toward100 reports per hour of elapsed time, at most one hour of catch-up',async()=>{
 assert.deepEqual([20,30,36,45,60,90,5*24*60].map(m=>batchSize(m*60000)),[34,50,60,75,100,100,100]);
 for(const [minutes,expected] of [[20,34],[36,60],[60,100],[240,100]]){const r=await check(journal({age:minutes*60000}));assert.equal(r.run,true);assert.equal(r.count,expected);}
 assert.equal((await check(journal({age:10*60000}))).count,undefined,'A batch that is not due has no size');
 const big=journal({count:MAX_BATCH,age:60*60000});assert.equal((await check(big)).count,100,'A recorded 100-report batch is a valid journal');
 const over=journal({count:MAX_BATCH+1});assert.throws(()=>validateMonitorJournal(over,{now}));
});
test('published failed or partial batches use15minute cooldown, never rapid5minute retry',async()=>{
 for(const mutate of [j=>{j.run.pipelineResult='failure';},j=>{j.reportArtifact.available=false;},j=>{j.evaluation.pdfFailed=2;},j=>{j.evaluation.generatedCustomerPDFs=28;},j=>{j.evaluation.browserResult='failure';}]){
  const j=journal({age:10*60000});mutate(j);const result=await check(j);assert.equal(result.run,false);assert.equal(result.cooldownMs,FAILED_COOLDOWN_MS);assert.equal(result.reason,'MONITOR_FAILURE_COOLDOWN');
  j.run.startedAt=new Date(time-FAILED_COOLDOWN_MS).toISOString();assert.equal((await check(j)).run,true);
 }
 const missing=journal({age:10*60000,pipelineResult:'failure'});missing.evaluation={...missing.evaluation,status:'cycle-unavailable',attempted:null,diagnosticPasses:null,traceFailures:null,generatedCustomerPDFs:null,pdfChecked:null,pdfFailed:null};
 assert.equal((await check(missing)).run,false);missing.run.startedAt=new Date(time-FAILED_COOLDOWN_MS).toISOString();assert.equal((await check(missing)).run,true);
});
test('numeric geometry failures do not become infrastructure-retry loops',async()=>{
 const j=journal({age:17*60000});j.evaluation.diagnosticPasses=0;j.evaluation.traceFailures=30; // past the 15-min retry gap, short of the 20-min cooldown
 const result=await check(j);assert.equal(result.run,false);assert.equal(result.cooldownMs,COMPLETE_COOLDOWN_MS);
});
test('explicit push and manual branch rehearsal bypass read gate while scheduled work stays on main',async()=>{
 let calls=0;const fetchImpl=async()=>{calls++;throw new Error('Must not fetch');};
 for(const event of ['push','workflow_dispatch']){
  const result=await evaluateMonitorAdmission({env:{...env,GITHUB_EVENT_NAME:event,GITHUB_REF:'refs/heads/rehearsal',GITHUB_TOKEN:undefined},fetchImpl,now});
  assert.equal(result.run,true);assert.equal(result.reason,'EXPLICIT_MONITOR_TRIGGER');assert.equal(result.count,34);
 }
 for(const changes of [{GITHUB_REF:'refs/heads/other'},{GITHUB_REPOSITORY:'other/repo'},{GITHUB_EVENT_NAME:'workflow_run'},{GITHUB_ACTIONS:'false'},{GITHUB_TOKEN:''},{GITHUB_API_URL:'https://untrusted.invalid'}]){
  assert.equal((await evaluateMonitorAdmission({env:{...env,...changes},fetchImpl,now})).run,false);
 }
 assert.equal(calls,0);
});
test('one fixed authenticated read admits404bootstrap only; HTTP/schema/network errors fail closed',async()=>{
 let calls=0;
 const result=await evaluateMonitorAdmission({env,now,fetchImpl:async(url,options)=>{
  calls++;assert.equal(url,MONITOR_JOURNAL_URL);assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer '+env.GITHUB_TOKEN);return reply({},404);
 }});
 assert.deepEqual(result,{run:true,reason:'MONITOR_JOURNAL_BOOTSTRAP',count:34});assert.equal(calls,1);
 for(const status of [401,403,429,500,503])assert.equal((await evaluateMonitorAdmission({env,now,fetchImpl:async()=>reply({private:'Do not echo'},status)})).run,false);
 const failed=await evaluateMonitorAdmission({env,now,fetchImpl:async()=>{throw new Error('private-account-details');}});assert.deepEqual(failed,{run:false,reason:'MONITOR_JOURNAL_UNAVAILABLE'});
 assert.doesNotMatch(JSON.stringify(failed),/private|synthetic-do-not-print/);
});
test('tampered provenance, unsafe counts and future or contradictory clocks block all numeric work',async()=>{
 for(const mutate of [
  j=>{j.repository='other/repo';},j=>{j.workflow='unreviewed.yml';},j=>{j.executionProfile='allowance-work';},j=>{j.modelRequests=1;},j=>{j.sourceRevision='not-a-sha';},
  j=>{j.run.url+='?foreign';},j=>{j.reportArtifact.name='foreign-artifact';},j=>{j.run.attempt=0;},j=>{j.productionReleaseApproved=true;},
  j=>{j.generatedAt=new Date(time+1).toISOString();},j=>{j.run.startedAt=new Date(time+1).toISOString();},j=>{j.generatedAt='2026-02-30T00:00:00Z';},
  j=>{j.run.startedAt=new Date(time-1000).toISOString();},j=>{j.evaluation.attempted=0;},j=>{j.evaluation.generatedCustomerPDFs=31;},
  j=>{j.evaluation.pdfChecked=31;},j=>{j.evaluation.pdfFailed=31;},j=>{j.evaluation.diagnosticPasses=31;},j=>{j.evaluation.traceFailures=31;},j=>{j.evaluation.attempted=null;},
 ]){const j=journal();mutate(j);assert.throws(()=>validateMonitorJournal(j,{now}));assert.equal((await check(j)).run,false);}
});
test('bounded contents encoding and JSON reject oversized, malformed and foreign files',async()=>{
 for(const bad of [{},[],{...envelope(journal()),type:'dir'},{...envelope(journal()),encoding:'utf-8'},{...envelope(journal()),sha:'wrong'},
  {...envelope(journal()),content:'%%%='},{...envelope(journal()),content:Buffer.alloc(65537).toString('base64')},{...envelope(journal()),content:Buffer.from('not JSON').toString('base64')}]){
  const result=await evaluateMonitorAdmission({env,now,fetchImpl:async()=>reply(bad)});assert.equal(result.run,false);
 }
 const oversized=await evaluateMonitorAdmission({env,now,fetchImpl:async()=>({ok:true,status:200,text:async()=>'x'.repeat(131073)})});assert.equal(oversized.reason,'MONITOR_JOURNAL_RESPONSE_LIMIT');
});
test('awaited output and summary contain only admission facts and skipped checks cannot reset journal cooldown',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'roof-admission-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const outputPath=join(dir,'output'),summaryPath=join(dir,'summary');let calls=0;
 const options={env,now,fetchImpl:async()=>{calls++;return reply(envelope(journal({age:5*60000})));}};
 const result=await evaluateMonitorAdmission(options);await writeMonitorAdmission(result,{outputPath,summaryPath});
 assert.equal(await readFile(outputPath,'utf8'),'run=false\ncount=0\n');assert.match(await readFile(summaryPath,'utf8'),/MONITOR_COMPLETE_COOLDOWN/);
 assert.equal((await evaluateMonitorAdmission(options)).run,false);assert.equal(calls,2,'No mutation or dispatch endpoint exists');
 await writeMonitorAdmission({run:true,reason:'EXPLICIT_MONITOR_TRIGGER',count:34},{outputPath});assert.equal(await readFile(outputPath,'utf8'),'run=false\ncount=0\nrun=true\ncount=34\n');
 await assert.rejects(writeMonitorAdmission({run:true,reason:'unsafe\nvalue',count:34},{outputPath}));
 for(const bad of [undefined,0,101,1.5,'34\nrun=true'])await assert.rejects(writeMonitorAdmission({run:true,reason:'MONITOR_BATCH_DUE',count:bad},{outputPath}),/bounded report count/);
});
