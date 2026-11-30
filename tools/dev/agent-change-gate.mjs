// Gate for agent-authored code changes (.github/workflows/agent-change-gate.yml). The workflow runs THIS file from the
// pull request's base commit, so a change cannot rewrite its own gate. A change passes only when:
//   1. it lives on branch agent/<caseId> and carries agent-change.json naming that case, its regression test, the author
//      model and an independent reviewer (a model of a different family, or a person);
//   2. the regression test, copied from the head into the base commit, FAILS there (it reproduces the case);
//   3. the same test PASSES on the head commit;
//   4. the core test suite passes on the head commit;
//   5. the repository owner's latest review is APPROVED on the pull request's latest commit.
// Commands: manifest | regression | suite | approval (see main()). Exit code 0 means the step passed.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const CASE_ID=/^case-[a-f0-9]{24}$/;
const MODEL=/^[A-Za-z0-9][A-Za-z0-9/_.:-]{0,199}$/,LOGIN=/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const TEST_FILE=/^(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]*test\.mjs$/;
const fail=message=>{throw Object.assign(new Error(message),{gate:true});};
const family=value=>String(value||'').toLowerCase().replace(/^free\//,'').replace(/[^a-z0-9]+/g,'-');
const safePath=p=>typeof p==='string'&&p.length<=200&&!path.isAbsolute(p)&&!p.split(/[\\/]/).some(s=>s===''||s==='.'||s==='..'||s.startsWith('-'))&&!/^\.github(\/|$)/.test(p);

/** The core suite the gate runs on the head commit: deterministic, no browser, no network, no keys. */
export const CORE_SUITE=Object.freeze([
  ['node','bench/modeltest.mjs'],['node','bench/smoke.mjs'],['node','bench/fixtures.mjs'],['node','bench/reporttest.mjs'],
  ['node','bench/takeofftest.mjs'],['node','bench/summarytest.mjs'],['node','bench/net-area-test.mjs'],['node','bench/geometrytest.mjs'],
  ['node','--test','server/*.test.mjs'],['node','--test','tools/dev/roof-monitor-admission.test.mjs'],['node','--test','tools/dev/agent-change-gate.test.mjs']]);

export function validateManifest(manifest,{headRef}={}){
  if(!manifest||typeof manifest!=='object'||Array.isArray(manifest)||manifest.schemaVersion!==1)fail('agent-change.json must be an object with schemaVersion 1');
  const {caseId,regressionTest:test,author,reviewer}=manifest;
  if(!CASE_ID.test(caseId||''))fail('caseId must be a case record id (case-<24 hex>)');
  if(headRef!==undefined&&headRef!=='agent/'+caseId)fail(`Agent changes live only on agent/${caseId}; this branch is ${headRef}`);
  if(!test||!Array.isArray(test.command)||test.command[0]!=='node'||test.command.length<2||test.command.length>4)fail('regressionTest.command is ["node", ...] with at most three arguments');
  for(const argument of test.command.slice(1))if(argument!=='--test'&&!safePath(argument))fail('regressionTest.command arguments are relative paths inside the repository, outside .github/');
  if(!Array.isArray(test.files)||!test.files.length||test.files.length>5||test.files.some(f=>!safePath(f)||!TEST_FILE.test(f)))fail('regressionTest.files lists one to five relative *test.mjs files');
  if(!test.command.slice(1).some(a=>test.files.includes(a)))fail('regressionTest.command must run one of regressionTest.files');
  if(!author||!MODEL.test(author.model||'')||!author.family)fail('author names the exact model id and its family');
  if(!reviewer||!['model','person'].includes(reviewer.kind))fail('reviewer.kind is "model" or "person"');
  if(reviewer.kind==='model'){
    if(!MODEL.test(reviewer.model||'')||!reviewer.family)fail('A model reviewer names its exact model id and family');
    if(reviewer.model===author.model||family(reviewer.family)===family(author.family))fail('The independent reviewer must be of a different model family than the author');
  }else if(!LOGIN.test(reviewer.login||''))fail('A person reviewer names a GitHub login');
  return {caseId,command:test.command,files:test.files,author,reviewer};
}

/** Copies the regression test files from the head checkout into the base checkout (so the test can fail there). */
export function stageRegression(manifest,{from,into}){
  for(const file of manifest.files){
    const source=path.join(from,file),target=path.join(into,file);
    if(!fs.lstatSync(source).isFile())fail(`Regression test ${file} is not a regular file in the head commit`);
    fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(source,target);
  }
}
export function run(command,{cwd,timeoutMs=10*60000}={}){
  const result=spawnSync(process.execPath,command.slice(1),{cwd,encoding:'utf8',timeout:timeoutMs,env:{PATH:process.env.PATH,HOME:process.env.HOME,CHROMIUM_PATH:process.env.CHROMIUM_PATH||''}});
  return {status:result.status,signal:result.signal,timedOut:result.error?.code==='ETIMEDOUT',output:((result.stdout||'')+(result.stderr||'')).slice(-4000)};
}
/** expect 'fail' on the base commit and 'pass' on the head commit. A timeout or crash by signal is never evidence. */
export function regressionVerdict(result,expect){
  if(result.timedOut||result.signal||result.status===null)return {ok:false,reason:`The regression test did not finish (${result.timedOut?'timeout':result.signal||'no exit status'}), which proves nothing`};
  if(expect==='fail')return result.status!==0?{ok:true,reason:'The regression test fails on the base commit: it reproduces the case'}:{ok:false,reason:'The regression test passes on the base commit, so it does not reproduce the case'};
  return result.status===0?{ok:true,reason:'The regression test passes on the head commit'}:{ok:false,reason:'The regression test fails on the head commit'};
}

/** The owner's most recent review that is not a plain comment must be APPROVED and on the latest commit. */
export function approvalVerdict(reviews,{owner,headSha}){
  if(!LOGIN.test(owner||'')||!/^[a-f0-9]{40}$/.test(headSha||''))fail('Owner login and head commit are required');
  const own=(Array.isArray(reviews)?reviews:[]).filter(r=>r?.user?.login?.toLowerCase()===owner.toLowerCase()&&['APPROVED','CHANGES_REQUESTED','DISMISSED'].includes(r.state))
    .sort((a,b)=>Date.parse(a.submitted_at)-Date.parse(b.submitted_at)||a.id-b.id);
  const last=own.at(-1);
  if(!last)return {ok:false,reason:`No review by the repository owner (${owner}) yet`};
  if(last.state!=='APPROVED')return {ok:false,reason:`The owner's latest review is ${last.state}`};
  if(last.commit_id!==headSha)return {ok:false,reason:`The owner approved ${String(last.commit_id).slice(0,12)}, not the latest commit ${headSha.slice(0,12)}`};
  return {ok:true,reason:`Approved by ${owner} on the latest commit`};
}
async function fetchReviews({repository,pr,token,fetchImpl=fetch}){
  const reviews=[];
  for(let page=1;page<=10;page++){
    const response=await fetchImpl(`https://api.github.com/repos/${repository}/pulls/${pr}/reviews?per_page=100&page=${page}`,{redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
    if(!response.ok)fail(`Reading reviews failed with HTTP ${response.status}`);
    const rows=await response.json();reviews.push(...rows);if(rows.length<100)break;
  }
  return reviews;
}

async function main(){
  const [command,...rest]=process.argv.slice(2),arg=name=>{const i=rest.indexOf(name);return i<0?null:rest[i+1];};
  const readManifest=()=>{const file=arg('--manifest')||arg('--file');if(!file||!fs.existsSync(file))fail('The pull request has no agent-change.json at the repository root');
    try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{fail('agent-change.json is not valid JSON');}};
  let verdict;
  if(command==='manifest'){const m=validateManifest(readManifest(),{headRef:arg('--head-ref')});verdict={ok:true,reason:`Case ${m.caseId}; author ${m.author.model}; reviewer ${m.reviewer.model||m.reviewer.login}`};}
  else if(command==='regression'){
    const m=validateManifest(readManifest()),expect=arg('--expect'),dir=path.resolve(arg('--in')||'.');
    if(!['fail','pass'].includes(expect))fail('--expect fail|pass');
    if(arg('--from'))stageRegression(m,{from:path.resolve(arg('--from')),into:dir});
    const result=run(m.command,{cwd:dir});verdict=regressionVerdict(result,expect);console.log(result.output);
  }else if(command==='suite'){
    const dir=path.resolve(arg('--in')||'.'),failures=[];
    for(const step of CORE_SUITE){const result=run(step,{cwd:dir});console.log(`${result.status===0?'pass':'FAIL'}  ${step.join(' ')}`);if(result.status!==0){failures.push(step.join(' '));console.log(result.output);}}
    verdict=failures.length?{ok:false,reason:'Core suite failures: '+failures.join('; ')}:{ok:true,reason:`All ${CORE_SUITE.length} core suite steps pass on the head commit`};
  }else if(command==='approval'){
    const token=process.env.GITHUB_TOKEN;if(!token)fail('A read token is required to list reviews');
    verdict=approvalVerdict(await fetchReviews({repository:arg('--repo'),pr:Number(arg('--pr')),token}),{owner:arg('--owner'),headSha:arg('--head-sha')});
  }else fail('Commands: manifest --file F --head-ref R | regression --manifest F --expect fail|pass --in DIR [--from DIR] | suite --in DIR | approval --repo O/R --pr N --owner LOGIN --head-sha SHA');
  console.log((verdict.ok?'PASS: ':'BLOCKED: ')+verdict.reason);
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,`- ${verdict.ok?'✅':'❌'} ${command}: ${verdict.reason}\n`);
  if(!verdict.ok)process.exitCode=1;
}
if(process.argv[1]===fileURLToPath(import.meta.url))main().catch(error=>{console.log('BLOCKED: '+error.message);process.exitCode=1;});
