// Read-only Actions observations; no APINEX credential, model output or account data.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {assertLabWrite} from './repo-writes.mjs';

export const PIPELINE_FILE='latest-pipeline.json';
export const PIPELINE_BRANCH='roof-cloud-status';
export const PIPELINE_JOB='generate-review-and-retain';
export const PIPELINE_CYCLE_STEP='Generate cases, run the application and independently review reports';
const SHA=/^[a-f0-9]{40}$/;
const WORKFLOWS=new Set(['roof-cloud.yml','roof-monitor.yml']);
const CONCLUSIONS=new Set(['success','failure','cancelled','skipped','timed_out','neutral','action_required','stale','startup_failure']);
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000;
const iso=ms=>new Date(ms).toISOString();
function identity(env,sourceRevision){
  if(!/^[\w.-]+\/[\w.-]+$/.test(env.GITHUB_REPOSITORY||'')||!/^\d+$/.test(env.GITHUB_RUN_ID||'')||!Number.isSafeInteger(Number(env.GITHUB_RUN_ATTEMPT))||Number(env.GITHUB_RUN_ATTEMPT)<1||!SHA.test(sourceRevision||'')||!SHA.test(env.GITHUB_SHA||''))
    fail('PIPELINE_IDENTITY_INVALID','Exact repository, run, attempt, workflow SHA and pinned runtime SHA are required');
  const workflow=env.ROOF_PIPELINE_WORKFLOW||'roof-cloud.yml';
  if(!WORKFLOWS.has(workflow))fail('PIPELINE_IDENTITY_INVALID','Only the two reviewed laboratory workflow files may publish observations');
  return {repository:env.GITHUB_REPOSITORY,id:String(env.GITHUB_RUN_ID),attempt:Number(env.GITHUB_RUN_ATTEMPT),sourceRevision,workflow};
}
function runIdentity(run,env,sourceRevision,now){
  const id=identity(env,sourceRevision),started=Date.parse(run?.run_started_at||'');
  if(String(run?.id)!==id.id||Number(run?.run_attempt)!==id.attempt||run?.head_sha!==env.GITHUB_SHA||!Number.isFinite(started)||started>now||run?.path!=='.github/workflows/'+id.workflow)
    fail('PIPELINE_RUN_MISMATCH','Actions observation does not match this exact workflow execution');
  return {...id,startedAt:iso(started),url:`https://github.com/${id.repository}/actions/runs/${id.id}`};
}
const executionStatus=value=>value?.status==='completed'?(value.conclusion==='success'?'complete':value.conclusion==='cancelled'?'paused':value.conclusion==='skipped'?'blocked':'failed'):value?.status==='in_progress'?'running':'waiting';
function finalFacts(cycle,sourceRevision){
  if(!cycle||cycle.schemaVersion!==1||cycle.sourceRevision!==sourceRevision)fail('PIPELINE_CYCLE_MISMATCH','Final cycle must bind the pinned runtime source');
  const m=cycle.metrics,p=cycle.pdfReview;
  if(!m||!p||![m.attempted,m.generatedCustomerPDFs,m.diagnosticPasses,m.traceFailures,p.checked,p.failed].every(integer)||m.attempted<1||m.attempted>100||
    m.generatedCustomerPDFs>m.attempted||m.diagnosticPasses+m.traceFailures>m.attempted||p.checked>m.attempted||p.failed>p.checked)
    fail('PIPELINE_COUNTS_INVALID','Final report counts must be finite and internally consistent');
  return {attempted:m.attempted,generated:m.generatedCustomerPDFs,passes:m.diagnosticPasses,traceFailures:m.traceFailures,pdfChecked:p.checked,pdfFailed:p.failed};
}
export function buildPipelineProgress({run,jobs,cycle=null,sourceRevision,env=process.env,now=Date.now,artifactAvailable=false}={}){
  const time=now(),id=runIdentity(run,env,sourceRevision,time);
  if(!Array.isArray(jobs)||jobs.length>100)fail('PIPELINE_JOBS_INVALID','A bounded Actions job inventory is required');
  const matches=jobs.filter(j=>j.name===PIPELINE_JOB);
  if(matches.length>1)fail('PIPELINE_JOBS_INVALID','Generation job identity is ambiguous');
  const job=matches[0],steps=Array.isArray(job?.steps)?job.steps:[],cycleSteps=steps.filter(s=>s.name===PIPELINE_CYCLE_STEP);
  if(cycleSteps.length>1)fail('PIPELINE_JOBS_INVALID','Cycle step identity is ambiguous');
  const step=cycleSteps[0],observed=executionStatus(job),stageTime=iso(time);
  const stage=(name,unit,status='skipped',code='NO_AUTOMATIC_CODE_CHANGE',completed=null,total=null)=>({id:name,status,completed,total,unit,updatedAt:stageTime,code});
  const stages=[stage('generate','reports','waiting','AWAITING_CYCLE_STEP'),stage('compare','checks','waiting','STEP_GROUPED'),
    stage('review','reviews','waiting','STEP_GROUPED'),stage('propose','proposals'),stage('verify','candidates'),stage('release','releases')];
  if(step?.status==='in_progress')stages[0]=stage('generate','reports','running','STEP_GROUPED');
  else if(step?.status==='completed')stages[0]=stage('generate','reports','unknown','COMPLETION_COUNTS_UNAVAILABLE');
  if(job?.status==='completed'&&!cycle){for(const s of stages.slice(0,3)){s.status=observed==='complete'?'unknown':observed;s.code='COMPLETION_COUNTS_UNAVAILABLE';}}
  let evaluation=null,baseline=null;
  if(cycle){
    const f=finalFacts(cycle,sourceRevision);evaluation={attempted:f.attempted,generatedCustomerPDFs:f.generated,diagnosticPasses:f.passes,traceFailures:f.traceFailures,pdfChecked:f.pdfChecked,pdfFailed:f.pdfFailed};
    stages[0]=stage('generate','reports',f.generated===f.attempted?'complete':'failed',f.generated===f.attempted?'REPORTS_GENERATED':'REPORTS_MISSING',f.generated,f.attempted);
    stages[1]=stage('compare','checks',f.passes===f.attempted&&f.pdfChecked===f.attempted&&f.pdfFailed===0&&f.traceFailures===0?'complete':'failed',
      f.passes===f.attempted&&f.pdfFailed===0&&f.pdfChecked===f.attempted&&f.traceFailures===0?'SYNTHETIC_CHECKS_COMPLETE':'DIAGNOSTIC_REVIEW_REQUIRED',f.pdfChecked,f.attempted);
    if(cycle.followup||cycle.baseline||cycle.executionMode==='review-existing'){
      if(!cycle.followup||!cycle.baseline||!SHA.test(cycle.baseline.sourceRevision||'')||!/^\d+$/.test(String(cycle.baseline.runId||'')))fail('PIPELINE_CYCLE_MISMATCH','Retained evidence requires its original run and source provenance');
      baseline={runId:String(cycle.baseline.runId),sourceRevision:cycle.baseline.sourceRevision};
      evaluation={...evaluation,generatedCustomerPDFs:0,newlyGeneratedCases:0,retainedCustomerPDFs:f.generated,evidenceMode:'retained-baseline'};
      stages[0]=stage('generate','reports','skipped','RETAINED_BASELINE_NO_NEW_REPORTS',0,0);
      stages[1]=stage('compare','checks','skipped','RETAINED_BASELINE_NOT_RECHECKED',0,0);
      const vision=cycle.fleet?.designReview,ceo=cycle.fleet?.agents?.find(row=>row.taskId===cycle.followup.ceoTaskId);
      const completed=Number(vision?.taskId===cycle.followup.visionTaskId&&vision?.reviewCompleted===true)+Number(ceo?.primaryValidated===true);
      stages[2]=stage('review','reviews',completed===2?'complete':'waiting','RETAINED_BASELINE_TARGETED_REVIEWS',completed,2);
    } else if(cycle.executionProfile==='deterministic-monitoring')stages[2]=stage('review','reviews','skipped','DETERMINISTIC_MONITOR_NO_INFERENCE',0,0);
    else if(cycle.caseWork){
      const c=cycle.caseWork.counts;
      if(!c||![c.workItems,c.independentlyReviewed].every(integer)||c.independentlyReviewed>c.workItems)fail('PIPELINE_COUNTS_INVALID','Independent work-review counts are invalid');
      stages[2]=stage('review','reviews',c.independentlyReviewed===c.workItems?'complete':'waiting','ADVISORY_INDEPENDENT_REVIEWS',c.independentlyReviewed,c.workItems);
      const proposals=cycle.caseWork.workItems?.filter(item=>item.author?.primaryValidated===true).length;
      if(integer(proposals)&&proposals<=c.workItems)stages[3]=stage('propose','proposals',proposals===c.workItems?'complete':'waiting','ADVISORY_PROPOSALS_ONLY',proposals,c.workItems);
    } else if(cycle.fleet&&Array.isArray(cycle.fleet.agents)){
      const count=cycle.fleet.agents.filter(a=>a.reviewStatus==='complete').length;
      stages[2]=stage('review','reviews',count===cycle.fleet.agents.length?'complete':'waiting','RECORDED_MODEL_REVIEWS',count,cycle.fleet.agents.length);
    } else if(Array.isArray(cycle.reviews)){
      const count=cycle.reviews.filter(r=>r.status==='complete').length;
      stages[2]=stage('review','reviews',count===cycle.reviews.length?'complete':'waiting','RECORDED_MODEL_REVIEWS',count,cycle.reviews.length);
    }
  }
  return {schemaVersion:1,repository:id.repository,workflow:id.workflow,generatedAt:stageTime,sourceRevision,
    run:{id:id.id,attempt:id.attempt,url:id.url,startedAt:id.startedAt,pipelineResult:CONCLUSIONS.has(job?.conclusion)?job.conclusion:'unknown'},
    status:observed,heartbeatSequence:0,final:!!cycle,stages,reportArtifact:{available:artifactAvailable===true,url:id.url+'#artifacts'},
    ...(evaluation?{evaluation}:{}),...(baseline?{baseline}:{}),productionReleaseApproved:false,fieldAccuracyValidated:false,
    scope:'Actual scheduled execution observations. Grouped running steps have unknown counts; completed synthetic evidence is not field accuracy, an implemented fix or release approval.'};
}
export function reconcilePipelineProgress(previous,candidate){
  if(!previous)return {...candidate,heartbeatSequence:1};
  if(previous.schemaVersion!==1||previous.repository!==candidate.repository||!WORKFLOWS.has(previous.workflow)||!SHA.test(previous.sourceRevision||'')||
    !/^\d+$/.test(previous.run?.id||'')||!Number.isSafeInteger(previous.run?.attempt)||previous.run.attempt<1||!integer(previous.heartbeatSequence)||
    !Number.isFinite(Date.parse(previous.run?.startedAt||''))||!Number.isFinite(Date.parse(previous.generatedAt||'')))fail('PIPELINE_PREVIOUS_INVALID','Existing pipeline journal is invalid; refusing replacement');
  const oldStart=Date.parse(previous.run.startedAt),newStart=Date.parse(candidate.run.startedAt),same=previous.run.id===candidate.run.id&&previous.run.attempt===candidate.run.attempt;
  if(oldStart>newStart||oldStart===newStart&&!same)return null;
  if(same){
    if(previous.sourceRevision!==candidate.sourceRevision||previous.workflow!==candidate.workflow)fail('PIPELINE_SOURCE_CONFLICT','The same execution cannot change runtime source or workflow');
    if(Date.parse(previous.generatedAt)>Date.parse(candidate.generatedAt)||previous.final&&!candidate.final)return null;
    const facts=value=>JSON.stringify({stages:value.stages.map(({updatedAt,...stage})=>stage),evaluation:value.evaluation||null,baseline:value.baseline||null});
    if(previous.final&&candidate.final&&facts(previous)!==facts(candidate))fail('PIPELINE_FINAL_CONFLICT','Final artifact counts are immutable within the same execution attempt');
  }
  return {...candidate,heartbeatSequence:same?previous.heartbeatSequence+1:1};
}
function github(env,fetchImpl){
  const token=env.GH_TOKEN||env.GITHUB_TOKEN;if(!token)fail('PIPELINE_AUTH_MISSING','GitHub observer credential is required');
  return async(path,{method='GET',body,allow404=false}={})=>{
    assertLabWrite({method,path,body});
    const response=await fetchImpl('https://api.github.com/repos/'+env.GITHUB_REPOSITORY+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    if(allow404&&response.status===404)return null;
    if(!response.ok)fail('PIPELINE_GITHUB_'+response.status,'GitHub pipeline observation/publication failed with HTTP '+response.status);
    const text=await response.text();if(Buffer.byteLength(text)>2*1024*1024)fail('PIPELINE_RESPONSE_LIMIT','Actions response exceeds2MiB');return text?JSON.parse(text):{};
  };
}
export async function publishPipelineProgress({sourceRevision,cycle=null,env=process.env,fetchImpl=fetch,now=Date.now}={}){
  const id=identity(env,sourceRevision),request=github(env,fetchImpl);
  const run=await request(`/actions/runs/${id.id}/attempts/${id.attempt}`),response=await request(`/actions/runs/${id.id}/attempts/${id.attempt}/jobs?per_page=100`);
  if(!integer(response.total_count)||response.total_count>100||!Array.isArray(response.jobs)||response.jobs.length!==response.total_count)fail('PIPELINE_JOBS_INVALID','Complete bounded job inventory is required');
  const candidate=buildPipelineProgress({run,jobs:response.jobs,cycle,sourceRevision,env,now,artifactAvailable:env.ROOF_CLOUD_ARTIFACT_AVAILABLE==='true'});
  const branch=await request(`/git/ref/heads/${PIPELINE_BRANCH}`,{allow404:true});
  if(!branch)await request('/git/refs',{method:'POST',body:{ref:'refs/heads/'+PIPELINE_BRANCH,sha:sourceRevision}});
  // A concurrent final publisher can win. Re-read once on CAS conflict, never force.
  for(let attempt=0;attempt<2;attempt++){
    const file=await request(`/contents/${PIPELINE_FILE}?ref=${PIPELINE_BRANCH}`,{allow404:true});let previous=null;
    if(file){if(file.type!=='file'||file.encoding!=='base64'||!SHA.test(file.sha||'')||typeof file.content!=='string'||file.content.length>175000)fail('PIPELINE_PREVIOUS_INVALID','Existing pipeline content metadata is invalid');
      try{previous=JSON.parse(Buffer.from(file.content,'base64').toString('utf8'));}catch{fail('PIPELINE_PREVIOUS_INVALID','Existing pipeline content is unreadable');}}
    const next=reconcilePipelineProgress(previous,candidate);if(!next)return{published:false,reason:'NEWER_OR_FINAL_PIPELINE_EXISTS',status:candidate};
    const bytes=Buffer.from(JSON.stringify(next,null,2)+'\n');if(bytes.length>65536)fail('PIPELINE_RESPONSE_LIMIT','Public pipeline journal exceeds64KiB');
    try{await request(`/contents/${PIPELINE_FILE}`,{method:'PUT',body:{branch:PIPELINE_BRANCH,message:`Record pipeline heartbeat ${id.id}/${id.attempt}/${next.heartbeatSequence}`,content:bytes.toString('base64'),...(file?{sha:file.sha}:{})}});return{published:true,status:next};}
    catch(error){if(attempt!==0||error.code!=='PIPELINE_GITHUB_409')throw error;}
  }
}
export async function watchPipelineProgress({sourceRevision,env=process.env,fetchImpl=fetch,now=Date.now,waitImpl=ms=>wait(ms),intervalMs=45000,runtimeMs=85*60000}={}){
  if(!Number.isInteger(intervalMs)||intervalMs<30000||intervalMs>60000||!Number.isInteger(runtimeMs)||runtimeMs<0||runtimeMs>=90*60000)fail('PIPELINE_WATCH_LIMIT','Observer interval is30..60seconds and runtime must be less than90minutes');
  const deadline=now()+runtimeMs;let heartbeats=0;
  while(now()<deadline){
    const observation=await publishPipelineProgress({sourceRevision,env,fetchImpl,now});heartbeats++;
    if(!observation.published||['complete','failed','blocked','paused'].includes(observation.status.status))return{heartbeats,status:observation.status.status};
    if(now()+intervalMs>=deadline)break;await waitImpl(intervalMs);
  }
  return{heartbeats,status:'observer-deadline',meaning:'No continued execution is inferred after the last observed heartbeat'};
}
async function main(){
  const arg=(name,fallback)=>{const i=process.argv.indexOf(name);return i<0?fallback:process.argv[i+1];},mode=process.argv[2],sourceRevision=arg('--source',process.env.ROOF_SOURCE_REVISION);
  if(mode==='watch')console.log(JSON.stringify(await watchPipelineProgress({sourceRevision,intervalMs:Number(arg('--interval-ms','45000')),runtimeMs:Number(arg('--runtime-ms',String(85*60000)))})));
  else if(mode==='publish'){
    let cycle=null;const path=arg('--cycle',null);if(path)try{const bytes=await readFile(path);if(bytes.length>2*1024*1024)fail('PIPELINE_RESPONSE_LIMIT','Cycle exceeds2MiB');cycle=JSON.parse(bytes);}catch(error){if(error.code!=='ENOENT')throw error;}
    console.log(JSON.stringify(await publishPipelineProgress({sourceRevision,cycle})));
  }else fail('PIPELINE_COMMAND_INVALID','Commands: watch or publish');
}
if(process.argv[1]===fileURLToPath(import.meta.url))main().catch(error=>{console.error(error.message);process.exitCode=1;});
