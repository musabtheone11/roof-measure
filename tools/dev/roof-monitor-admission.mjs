// Host-controlled numerical admission only. Never dispatches a workflow or inference.
import {appendFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

export const MONITOR_REPOSITORY='musabtheone11/roof-measure';
export const MONITOR_JOURNAL_URL=`https://api.github.com/repos/${MONITOR_REPOSITORY}/contents/latest-monitor.json?ref=roof-cloud-status`;
export const COMPLETE_COOLDOWN_MS=20*60*1000;
export const FAILED_COOLDOWN_MS=15*60*1000;
// 100 synthetic reports per hour. GitHub fires this schedule far less often than every 5 minutes, so each batch is
// sized from the time since the last batch started (100 per hour of elapsed time), bounded to 34..100: a missed slot is
// made up, but never more than one hour's worth. 100 reports take about a minute to generate.
export const TARGET_REPORTS_PER_HOUR=100;
export const MIN_BATCH=34,MAX_BATCH=100,DEFAULT_BATCH=34;
export function batchSize(elapsedMs){
  if(!Number.isFinite(elapsedMs)||elapsedMs<0)return DEFAULT_BATCH;
  return Math.min(MAX_BATCH,Math.max(MIN_BATCH,Math.round(TARGET_REPORTS_PER_HOUR*elapsedMs/3600000)));
}
const MAX_RESPONSE=128*1024,MAX_JOURNAL=64*1024;
const SHA=/^[a-f0-9]{40}$/;
const RESULTS=new Set(['success','failure','cancelled','skipped','unknown']);
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=MAX_BATCH;
function timestamp(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value))fail('MONITOR_JOURNAL_INVALID','An exact UTC timestamp is required');
  const ms=Date.parse(value);
  if(!Number.isSafeInteger(ms)||new Date(ms).toISOString().replace('.000Z','Z')!==value.replace('.000Z','Z'))fail('MONITOR_JOURNAL_INVALID','Invalid UTC timestamp');
  return ms;
}
export function validateMonitorJournal(journal,{now=Date.now}={}){
  const time=now();
  if(!Number.isSafeInteger(time)||!object(journal)||journal.schemaVersion!==1||journal.repository!==MONITOR_REPOSITORY||
    !['roof-monitor.yml','roof-cloud.yml'].includes(journal.workflow)||journal.executionProfile!=='deterministic-monitoring'||
    !SHA.test(journal.sourceRevision||'')||journal.modelRequests!==0||journal.productionReleaseApproved!==false||journal.fieldAccuracyValidated!==false||
    !object(journal.run)||!/^[1-9]\d{0,19}$/.test(journal.run.id||'')||!Number.isSafeInteger(journal.run.attempt)||journal.run.attempt<1||journal.run.attempt>1000||
    !RESULTS.has(journal.run.pipelineResult)||!object(journal.evaluation)||!object(journal.reportArtifact))fail('MONITOR_JOURNAL_INVALID','Journal must describe the trusted zero-inference monitor protocol');
  const runURL=`https://github.com/${MONITOR_REPOSITORY}/actions/runs/${journal.run.id}`;
  if(journal.run.url!==runURL||journal.reportArtifact.url!==runURL+'#artifacts'||journal.reportArtifact.name!==`roof-cloud-reports-${journal.run.id}-${journal.run.attempt}`||
    typeof journal.reportArtifact.available!=='boolean')fail('MONITOR_JOURNAL_INVALID','Run and report artifact provenance must agree');
  const startedAt=timestamp(journal.run.startedAt),publishedAt=timestamp(journal.generatedAt);
  if(startedAt>time||publishedAt>time||publishedAt<startedAt)fail('MONITOR_JOURNAL_TIME_INVALID','Future or contradictory journal times cannot admit work');
  const e=journal.evaluation;
  if(!['review-required','synthetic-monitoring-pass','cycle-unavailable'].includes(e.status)||!RESULTS.has(e.browserResult)||
    e.productionReleaseApproved!==false||e.fieldAccuracyValidated!==false)fail('MONITOR_JOURNAL_INVALID','Monitor checks cannot claim measurement or release approval');
  const fields=['attempted','diagnosticPasses','traceFailures','generatedCustomerPDFs','pdfChecked','pdfFailed'];
  const allNull=fields.every(k=>e[k]===null);
  if(allNull){
    if(e.status!=='cycle-unavailable'||journal.run.pipelineResult==='success')fail('MONITOR_JOURNAL_INVALID','Missing measurements require an explicitly unavailable non-success cycle');
  }else if(!fields.every(k=>count(e[k]))||e.attempted<1||e.generatedCustomerPDFs>e.attempted||e.diagnosticPasses+e.traceFailures>e.attempted||e.pdfChecked>e.attempted||e.pdfFailed>e.pdfChecked||e.status==='cycle-unavailable'){
    fail('MONITOR_JOURNAL_INVALID','Published numerical counts must be finite and internally consistent');
  }
  // Numeric diagnostic failures are normal evidence, not an infrastructure retry.
  const complete=!allNull&&journal.run.pipelineResult==='success'&&journal.reportArtifact.available&&
    e.generatedCustomerPDFs===e.attempted&&e.pdfChecked===e.attempted&&e.pdfFailed===0&&e.browserResult==='success';
  return {runId:journal.run.id,startedAt,publishedAt,complete,attempted:allNull?null:e.attempted};
}
function decodeJournal(envelope){
  if(!object(envelope)||envelope.type!=='file'||envelope.encoding!=='base64'||!SHA.test(envelope.sha||'')||typeof envelope.content!=='string'||envelope.content.length>MAX_RESPONSE)
    fail('MONITOR_JOURNAL_INVALID','GitHub must return a bounded file contents envelope');
  const encoded=envelope.content.replace(/[\r\n]/g,'');
  if(!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)||encoded.length%4!==0)fail('MONITOR_JOURNAL_INVALID','Journal encoding is invalid');
  const bytes=Buffer.from(encoded,'base64');
  if(!bytes.length||bytes.length>MAX_JOURNAL||bytes.toString('base64')!==encoded)fail('MONITOR_JOURNAL_INVALID','Decoded journal exceeds its bound or encoding contract');
  try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{fail('MONITOR_JOURNAL_INVALID','Journal is not valid UTF-8 JSON');}
}
export async function evaluateMonitorAdmission({env=process.env,fetchImpl=fetch,now=Date.now}={}){
  const closed=reason=>({run:false,reason});
  if(env.GITHUB_REPOSITORY!==MONITOR_REPOSITORY)return closed('MONITOR_REPOSITORY_MISMATCH');
  if(['push','workflow_dispatch'].includes(env.GITHUB_EVENT_NAME))return {run:true,reason:'EXPLICIT_MONITOR_TRIGGER',count:DEFAULT_BATCH};
  if(env.GITHUB_EVENT_NAME!=='schedule')return closed('MONITOR_TRIGGER_UNSUPPORTED');
  if(env.GITHUB_REF!=='refs/heads/main')return closed('MONITOR_SCHEDULE_DEFAULT_BRANCH_ONLY');
  if(env.GITHUB_ACTIONS!=='true'||env.GITHUB_SERVER_URL&&env.GITHUB_SERVER_URL!=='https://github.com'||env.GITHUB_API_URL&&env.GITHUB_API_URL!=='https://api.github.com')return closed('MONITOR_HOST_CONTEXT_INVALID');
  const token=env.GITHUB_TOKEN||env.GH_TOKEN;
  if(typeof token!=='string'||!token.trim())return closed('MONITOR_READ_AUTH_REQUIRED');
  try{
    const response=await fetchImpl(MONITOR_JOURNAL_URL,{method:'GET',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
    if(response.status===404)return {run:true,reason:'MONITOR_JOURNAL_BOOTSTRAP',count:DEFAULT_BATCH};
    if(!response.ok)return closed('MONITOR_JOURNAL_HTTP_'+response.status);
    const declared=Number(response.headers?.get?.('content-length'));
    if(Number.isFinite(declared)&&declared>MAX_RESPONSE)return closed('MONITOR_JOURNAL_RESPONSE_LIMIT');
    const text=await response.text();if(Buffer.byteLength(text)>MAX_RESPONSE)return closed('MONITOR_JOURNAL_RESPONSE_LIMIT');
    let envelope;try{envelope=JSON.parse(text);}catch{return closed('MONITOR_JOURNAL_INVALID');}
    const prior=validateMonitorJournal(decodeJournal(envelope),{now});
    const elapsedMs=now()-prior.startedAt,cooldownMs=prior.complete?COMPLETE_COOLDOWN_MS:FAILED_COOLDOWN_MS;
    const due=elapsedMs>=cooldownMs;
    return {run:due,reason:due?'MONITOR_BATCH_DUE':prior.complete?'MONITOR_COMPLETE_COOLDOWN':'MONITOR_FAILURE_COOLDOWN',
      ...(due?{count:batchSize(elapsedMs)}:{}),referenceRunId:prior.runId,cooldownMs,elapsedMs,nextEligibleAt:new Date(prior.startedAt+cooldownMs).toISOString()};
  }catch(error){return closed(typeof error.code==='string'&&/^MONITOR_[A-Z_]+$/.test(error.code)?error.code:'MONITOR_JOURNAL_UNAVAILABLE');}
}
export async function writeMonitorAdmission(result,{outputPath=process.env.GITHUB_OUTPUT,summaryPath=process.env.GITHUB_STEP_SUMMARY}={}){
  if(!object(result)||typeof result.run!=='boolean'||!/^MONITOR_[A-Z0-9_]+$|^EXPLICIT_MONITOR_TRIGGER$/.test(result.reason||''))fail('MONITOR_OUTPUT_INVALID','Only bounded admission facts may be written');
  const size=result.run?result.count:0;
  if(result.run&&!(Number.isSafeInteger(size)&&size>=1&&size<=MAX_BATCH))fail('MONITOR_OUTPUT_INVALID','An admitted batch needs a bounded report count');
  if(!outputPath)fail('MONITOR_OUTPUT_MISSING','GITHUB_OUTPUT is required for the admission job');
  await appendFile(outputPath,`run=${result.run?'true':'false'}\ncount=${size}\n`);
  if(summaryPath)await appendFile(summaryPath,`### Numerical monitor admission\n\nRun batch: **${result.run?`yes, ${size} reports`:'no'}**. Reason: \`${result.reason}\`. Target: ${TARGET_REPORTS_PER_HOUR} reports per hour.\n\nThis gate makes no model calls and dispatches no workflow. Scheduled cadence is best effort.\n`);
}
async function main() {
  const result = await evaluateMonitorAdmission();
  await writeMonitorAdmission(result);
  console.log(JSON.stringify(result));
  const routineSkip = ['MONITOR_COMPLETE_COOLDOWN', 'MONITOR_FAILURE_COOLDOWN', 'MONITOR_REPOSITORY_MISMATCH'];
  if (!result.run && !routineSkip.includes(result.reason)) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.error('MONITOR_ADMISSION_OUTPUT_FAILED');
    process.exitCode = 1;
  });
}
