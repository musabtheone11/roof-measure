import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {validateManifest,stageRegression,run,regressionVerdict,approvalVerdict,CORE_SUITE} from './agent-change-gate.mjs';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','..');
const caseId='case-'+'a'.repeat(24),head='b'.repeat(40);
const manifest=(over={})=>({schemaVersion:1,caseId,regressionTest:{command:['node','--test','bench/edge-case.test.mjs'],files:['bench/edge-case.test.mjs']},
  author:{model:'free/qwen-3.8-max',family:'qwen'},reviewer:{kind:'model',model:'free/gemini-3.8-flash',family:'gemini'},...over});

test('the manifest binds the change to agent/<caseId>, a runnable regression test and an independent reviewer',()=>{
  assert.equal(validateManifest(manifest(),{headRef:'agent/'+caseId}).caseId,caseId);
  assert.equal(validateManifest(manifest({reviewer:{kind:'person',login:'musabtheone11'}})).reviewer.login,'musabtheone11');
  const refused=[
    [manifest(),{headRef:'feature/x'},/only on agent\/case-/],
    [manifest(),{headRef:'agent/case-'+'b'.repeat(24)},/only on agent/],
    [manifest({caseId:'case-123'}),{},/caseId/],
    [manifest({schemaVersion:2}),{},/schemaVersion/],
    [manifest({reviewer:{kind:'model',model:'free/qwen-3.8-flash',family:'Qwen'}}),{},/different model family/],
    [manifest({reviewer:{kind:'model',model:'free/qwen-3.8-max',family:'other'}}),{},/different model family/],
    [manifest({reviewer:{kind:'person',login:''}}),{},/login/],
    [manifest({reviewer:{kind:'self'}}),{},/reviewer.kind/],
    [manifest({author:{model:'free/qwen-3.8-max'}}),{},/family/],
    [manifest({regressionTest:{command:['bash','-c','true'],files:['bench/edge-case.test.mjs']}}),{},/\["node"/],
    [manifest({regressionTest:{command:['node','../outside.test.mjs'],files:['../outside.test.mjs']}}),{},/relative paths/],
    [manifest({regressionTest:{command:['node','.github/x.test.mjs'],files:['.github/x.test.mjs']}}),{},/outside \.github/],
    [manifest({regressionTest:{command:['node','-e','process.exit(1)'],files:['bench/edge-case.test.mjs']}}),{},/relative paths/],
    [manifest({regressionTest:{command:['node','bench/other.test.mjs'],files:['bench/edge-case.test.mjs']}}),{},/must run one of/],
    [manifest({regressionTest:{command:['node','bench/edge.mjs'],files:['bench/edge.mjs']}}),{},/test\.mjs/],
    [null,{},/schemaVersion 1/]];
  for(const [m,opts,message] of refused)assert.throws(()=>validateManifest(m,opts),message,JSON.stringify(m));
});

test('the regression test must fail on the base commit and pass on the head commit',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agent-gate-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const base=path.join(dir,'base'),headDir=path.join(dir,'head');
  for(const [root,value] of [[base,41],[headDir,42]]){fs.mkdirSync(path.join(root,'bench'),{recursive:true});fs.writeFileSync(path.join(root,'bench','area.mjs'),`export const area=()=>${value};\n`);}
  fs.writeFileSync(path.join(headDir,'bench','edge-case.test.mjs'),"import test from 'node:test';import assert from 'node:assert/strict';import {area} from './area.mjs';test('case',()=>assert.equal(area(),42));\n");
  const m=validateManifest(manifest());
  stageRegression(m,{from:headDir,into:base});
  assert.ok(fs.existsSync(path.join(base,'bench','edge-case.test.mjs')),'The head test is copied into the base checkout.');
  assert.deepEqual(regressionVerdict(run(m.command,{cwd:base}),'fail').ok,true);
  assert.deepEqual(regressionVerdict(run(m.command,{cwd:headDir}),'pass').ok,true);
  assert.equal(regressionVerdict(run(m.command,{cwd:headDir}),'fail').ok,false,'A test that already passes on base reproduces nothing.');
  assert.equal(regressionVerdict(run(m.command,{cwd:base}),'pass').ok,false);
  assert.equal(regressionVerdict({status:null,signal:'SIGKILL'},'fail').ok,false,'A crash is not a failing test.');
  assert.equal(regressionVerdict({status:null,timedOut:true},'fail').ok,false,'A timeout is not a failing test.');
  fs.symlinkSync('/etc/hostname',path.join(headDir,'bench','link.test.mjs'));
  assert.throws(()=>stageRegression({files:['bench/link.test.mjs']},{from:headDir,into:base}),/not a regular file/);
});

test('only the owner’s latest review, APPROVED on the latest commit, passes',()=>{
  const r=(id,login,state,commit,at)=>({id,user:{login},state,commit_id:commit,submitted_at:at});
  const old='c'.repeat(40),owner='musabtheone11';
  const cases=[
    [[],false,/No review by the repository owner/],
    [[r(1,'someone','APPROVED',head,'2026-11-30T10:00:00Z')],false,/No review by the repository owner/],
    [[r(1,owner,'APPROVED',old,'2026-11-30T10:00:00Z')],false,/not the latest commit/],
    [[r(1,owner,'APPROVED',head,'2026-11-30T10:00:00Z')],true,/Approved by/],
    [[r(1,'MusabTheOne11','APPROVED',head,'2026-11-30T10:00:00Z')],true,/Approved by/],
    [[r(1,owner,'APPROVED',head,'2026-11-30T10:00:00Z'),r(2,owner,'CHANGES_REQUESTED',head,'2026-11-30T11:00:00Z')],false,/CHANGES_REQUESTED/],
    [[r(1,owner,'CHANGES_REQUESTED',head,'2026-11-30T10:00:00Z'),r(2,owner,'APPROVED',head,'2026-11-30T11:00:00Z')],true,/Approved/],
    [[r(1,owner,'APPROVED',head,'2026-11-30T10:00:00Z'),r(2,owner,'COMMENTED',head,'2026-11-30T11:00:00Z')],true,/Approved/],
    [[r(1,owner,'APPROVED',head,'2026-11-30T10:00:00Z'),r(2,owner,'DISMISSED',head,'2026-11-30T11:00:00Z')],false,/DISMISSED/]];
  for(const [reviews,ok,reason] of cases){const v=approvalVerdict(reviews,{owner,headSha:head});assert.equal(v.ok,ok,JSON.stringify(reviews));assert.match(v.reason,reason);}
  assert.throws(()=>approvalVerdict([],{owner:'',headSha:head}),/required/);
});

test('the command line exits nonzero for a refused manifest and names the reason',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agent-gate-cli-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'agent-change.json');fs.writeFileSync(file,JSON.stringify(manifest()));
  const script=path.join(ROOT,'tools','dev','agent-change-gate.mjs');
  let r=spawnSync(process.execPath,[script,'manifest','--file',file,'--head-ref','agent/'+caseId],{encoding:'utf8'});assert.equal(r.status,0,r.stdout);assert.match(r.stdout,/^PASS: Case case-a+/m);
  r=spawnSync(process.execPath,[script,'manifest','--file',file,'--head-ref','main'],{encoding:'utf8'});assert.equal(r.status,1);assert.match(r.stdout,/BLOCKED: Agent changes live only on agent\//);
  r=spawnSync(process.execPath,[script,'manifest','--file',path.join(dir,'missing.json'),'--head-ref','agent/'+caseId],{encoding:'utf8'});assert.equal(r.status,1);assert.match(r.stdout,/no agent-change\.json/);
});

test('the core suite names only files that exist in this repository',()=>{
  for(const step of CORE_SUITE)for(const arg of step.slice(1).filter(a=>a!=='--test'&&!a.includes('*')))assert.ok(fs.existsSync(path.join(ROOT,arg)),arg);
});
