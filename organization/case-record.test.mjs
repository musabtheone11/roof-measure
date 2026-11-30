import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {OrgStore} from './store.mjs';
import {MODEL_CATALOG,textAllowanceReservationUnits} from './model-catalog.mjs';
import {buildMetricFacts} from './model-fleet.mjs';
import {CASE_WORK_QUESTIONS,buildCaseWorkPlan,runCaseWorkQueue} from './case-work-queue.mjs';
import {buildCloudCaseWorkPackets} from './case-work-packets.mjs';
import {runCloudCases,analyticOracle} from './cloud-cases.mjs';
import {caseIdentity,QUESTION_CODES,recordCaseWork,listCaseRecords,getCaseRecord,correctCaseRecord,upsertCaseRecord,exportCaseRecords,
  publicCaseRecord,sanitizePublicCase,assertNoImagery,googleSolarSource,disagreementOf,deriveOutcome,caseCost,syntheticRegion,
  renderSyntheticFixture,syntheticRasterSha256,PUBLIC_REAL_PROPERTY_FIELDS,RETENTION} from './case-record.mjs';

const digest=x=>createHash('sha256').update(x).digest('hex');
const AUTHOR='free/qwen-3.8-max',REVIEWER='free/gemini-3.8-flash';
function result(task,context,decision){return{schemaVersion:1,taskId:task.id,role:task.role,sourceRevision:task.sourceRevision,datasetRevision:task.datasetRevision,
  candidateHash:task.candidateHash,policyVersion:task.policyVersion,inputHashes:task.inputHashes,decision,
  findings:[{code:'COUNTEREXAMPLE',severity:'warning',message:'A targeted regression is required.',evidence:['verification']}],
  artifactRefs:[],summary:'A bounded engineering hypothesis; no implemented fix.',metricClaims:context.trustedMetricFacts,
  payload:task.role==='engineering'?{hypothesis:'Reject disconnected eave fragments by connectivity.',patchArtifact:null,predictedMetric:'Extra roof edges fall to zero on this case.'}:
    {counterexamples:['A genuine short eave must survive.'],recommendation:'Test the invariant on the unchanged oracle.'},
  ...(task.constraints?.reviewTaskId?{peerReview:{taskId:task.constraints.reviewTaskId,decision:'pass',findings:['The hypothesis matches the supplied case.']}}:{})};}

// One real synthetic batch (seed 3: roof-000-2 fails on edges, facets and an extra segment), a ledger with two qualified
// free models from different families, and the real case-work queue with a stand-in provider that makes no network call.
async function pipeline(t){
  const dir=mkdtempSync(join(tmpdir(),'roof-case-record-')),store=new OrgStore(join(dir,'state'));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
  store.setControl('running');
  const hold=model=>({reservedUnits:textAllowanceReservationUnits(model,8000),remainingUnits:2000000000,observedAt:store.now(),expiresAt:store.now()+3600000,periodKey:'test-period',unlimited:false});
  for(const [model,role] of [[AUTHOR,'engineering'],[REVIEWER,'critique']]){
    const context={metrics:{attempted:1,diagnosticPasses:0,reviewRequired:1},pdfReview:{checked:1,failed:0}};context.trustedMetricFacts=buildMetricFacts(context);
    const saved=store.putArtifact(JSON.stringify(context)),task={schemaVersion:1,id:'qualified-'+role,workflowId:'qualification-'+role,role,actorId:'fleet-'+digest(model).slice(0,24),
      sourceRevision:'original',datasetRevision:'qualified-test',candidateHash:'d'.repeat(64),policyVersion:'qualified-test',inputHashes:[saved.hash],artifacts:[saved.hash],maxAttempts:1,
      constraints:{requireMetricClaims:true,maxOutputTokens:8000}};
    store.enqueue(task);const lease=store.claim('q'),attempt=store.reserve(task.id,'q',lease.fence,{usd:0,requestLimit:8,maxUsd:0,hourUsd:3,dayUsd:3,weekUsd:20,monthUsd:80,allowance:hold(model)});
    store.dispatch(attempt,'q',lease.fence);store.settle(attempt,'q',lease.fence,{reportedUsd:0});
    const artifact=store.putArtifact(JSON.stringify({result:result(task,context,'revise'),execution:{requestedModel:model,returnedModel:model,promptVersion:'organization-v2-compact',settings:{route:'chat/completions',responseFormat:'json_object'},transport:'json'}}));
    store.finish(task.id,'q',lease.fence,{status:'complete',result:{resultHash:artifact.hash,primaryValidated:true}});
  }
  const outputDir=join(dir,'out'),generated=await runCloudCases({outputDir,seed:3,count:3,sourceRevision:'e'.repeat(40)});
  const packets=buildCloudCaseWorkPackets({generated,outputDir,pdfResults:generated.cases.map(c=>({id:c.id,ok:true,pdfSha256:'0'.repeat(64),dataSha256:'0'.repeat(64),textCharacters:1})),store});
  const plan=buildCaseWorkPlan({store,measurementIdentity:{engineSourceHashes:generated.engineSourceHashes,generatorSourceSha256:generated.generatorSourceSha256},casePackets:packets});
  const prompts=[];
  const requestRole=async(task,options)=>{
    const attempt=await options.reserve({usd:0,allowance:hold(options.model)});await options.onDispatch(attempt);
    await options.onUsage(attempt,{reportedUsd:0,reportedAllowanceUnits:null,estimatedAllowanceUnits:200});
    const body=JSON.stringify({model:options.model,task:task.id}),sha=digest(body);prompts.push({taskId:task.id,sha});
    const response={result:result(task,options.context,'revise'),execution:{requestedModel:options.model,returnedModel:options.model,promptVersion:'organization-v2-compact',
      promptTemplateId:'organization-v2-compact',renderedPromptSha256:sha,billingTier:'free-allowance',requestId:'req-'+task.id.slice(-12),settings:{route:'chat/completions',responseFormat:'json_object'},transport:'json'}};
    options.onResponse?.({execution:response.execution,content:JSON.stringify(response.result)});return response;
  };
  const catalog=MODEL_CATALOG.filter(m=>[AUTHOR,REVIEWER].includes(m.id)),roster={ids:catalog.map(m=>m.id),checkedAt:new Date().toISOString()};
  const caseWork=await runCaseWorkQueue({store,plan,sourceRevision:'f'.repeat(40),apiKey:'mock-no-network',paidAllowed:true,requestRole,catalog,roster,
    catalogAudit:{status:'verified',checkedAt:roster.checkedAt,hash:'c'.repeat(64),issuesByModel:{}},minimumDispatchIntervalMs:0});
  const run={runId:'4242',attempt:1,workflow:'roof-cloud.yml',repository:'owner/repo',sourceRevision:'f'.repeat(40)};
  return {store,dir,outputDir,generated,caseWork,run,prompts};
}

test('the case-work questions and the region rules name the same issue codes',()=>{
  assert.deepEqual(Object.fromEntries(CASE_WORK_QUESTIONS.map(q=>[q.id.replace(/:v\d+$/,''),q.codes])),QUESTION_CODES);
});
test('the case id is a dedupe key over input identity and task contract, and is branch-safe',()=>{
  const a=caseIdentity({inputIdentity:{kind:'synthetic',caseHash:'1'.repeat(64)},contract:{protocol:'p',questionId:'q:v1'}});
  assert.match(a.caseId,/^case-[a-f0-9]{24}$/);
  assert.deepEqual(caseIdentity({contract:{questionId:'q:v1',protocol:'p'},inputIdentity:{caseHash:'1'.repeat(64),kind:'synthetic'}}),a,'Key order does not matter.');
  assert.notEqual(caseIdentity({inputIdentity:{kind:'synthetic',caseHash:'1'.repeat(64)},contract:{protocol:'p',questionId:'r:v1'}}).caseId,a.caseId);
});
test('the region is drawn in the generated raster pixels from the analytic roof, not from tracer or model output',async()=>{
  const fixture={id:'roof-000-0',seed:7,kind:'hip',widthM:8,lengthM:14,riseIn12:6,rotationDeg:30,options:{noise:.015,blur:.6,hard:false,clutter:false,trees:0}};
  const scene=await renderSyntheticFixture(fixture),grid={E0:scene.E0,N0:scene.N0,px:scene.px,width:scene.w,height:scene.h};
  const oracle=analyticOracle({...fixture,propertyGroup:'g'}),ab=oracle.edges.find(e=>e.id==='AB');
  const region=syntheticRegion({fixture,grid,questionId:'edge-fit-drift:v1',issues:[{code:'EDGE_LENGTH_OUTSIDE_DIAGNOSTIC_TOLERANCE',detail:'AB'},{code:'EXTRAEDGES',detail:[]}]});
  const line=region.features.find(f=>f.kind==='expected-edge'&&f.id==='AB').line;
  assert.deepEqual(line.map(p=>p.map(Math.round)),ab.endsM.map(([E,N])=>[Math.round((E-grid.E0)/grid.px),Math.round((grid.N0-N)/grid.px)]));
  assert.deepEqual(region.issueCodes,['EDGE_LENGTH_OUTSIDE_DIAGNOSTIC_TOLERANCE'],'Only the question’s own codes define its region.');
  assert.ok(region.box[0]>=0&&region.box[1]>=0&&region.box[2]<=grid.width&&region.box[3]<=grid.height);
  const area=syntheticRegion({fixture,grid,questionId:'sloped-area-fit:v1',issues:[{code:'AREA_OUTSIDE_DIAGNOSTIC_TOLERANCE',detail:{}}]});
  assert.deepEqual(area.features.map(f=>f.kind),['footprint']);
  assert.equal(syntheticRasterSha256(scene),syntheticRasterSha256(await renderSyntheticFixture(fixture)),'The same seed regenerates the same raster.');
});

test('every dispatched proposal becomes one owned case record that leads from the result to its source evidence',async t=>{
  const {store,outputDir,generated,caseWork,run,prompts}=await pipeline(t);
  assert.ok(caseWork.workItems.length>=2,'The failing synthetic case yields several questions.');
  const {records,skipped}=await recordCaseWork({store,caseWork,generated,outputDir,run,now:()=>Date.parse('2026-11-30T12:00:00Z')});
  assert.equal(records.length,caseWork.workItems.filter(i=>i.author?.attempted).length);assert.equal(skipped.length,0);
  assert.equal(new Set(records.map(r=>r.caseId)).size,records.length);
  for(const record of records){
    const item=caseWork.workItems.find(i=>i.workId===record.workId),fixture=generated.cases.find(c=>c.id===item.caseId);
    assert.equal(record.runs[0].runId,'4242');assert.equal(record.runs[0].workflow,'roof-cloud.yml');assert.equal(record.runs[0].sourceRevision,'f'.repeat(40));
    assert.equal(record.runs[0].ledgerWorkflowId,caseWork.workItems[0].assignment.workflowId);
    // exact model, route, prompt template and prompt hash, contract version
    assert.equal(record.proposal.model,AUTHOR);assert.equal(record.proposal.route,'free');assert.equal(record.proposal.promptTemplateId,'organization-v2-compact');
    assert.equal(record.proposal.renderedPromptSha256,prompts.find(p=>p.taskId===item.author.taskId).sha);
    assert.equal(record.proposal.contract.policyVersion,'development-case-work-v1');assert.match(record.proposal.contract.payloadContractSha256,/^[a-f0-9]{64}$/);
    // source identity: seed and generator, regenerated and hash-checked, no image
    assert.equal(record.source.kind,'synthetic');assert.equal(record.source.rasterSha256,fixture.inputHash);assert.equal(record.source.regeneratedMatches,true);
    assert.equal(record.source.generatorSourceSha256,generated.generatorSourceSha256);assert.equal(typeof record.source.seed,'number');
    assert.ok(record.region.box[2]<=record.source.grid.width&&record.region.box[3]<=record.source.grid.height);
    // checks, independent verdict, disagreement, outcome, owner, cost, timeline
    assert.equal(record.checks.diagnosticPass,false);assert.ok(record.checks.issueCodes.length);
    assert.equal(record.review.model,REVIEWER);assert.equal(record.review.peerReview.decision,'pass');
    assert.deepEqual(record.disagreement.fields.map(f=>f.field),['decision'],'Author revise vs reviewer pass is a recorded disagreement.');
    assert.deepEqual(record.outcome,{outcome:'needs-human',reason:'REVIEWER_DISAGREES'});
    assert.equal(record.owner.assignee,'repository-owner');assert.equal(record.owner.dueAt,new Date(Date.parse(record.firstSeenAt)+7*86400000).toISOString());
    assert.deepEqual([record.cost.settledUsd,record.cost.reservedUsd,record.cost.unknownUsd,record.cost.requests],[0,0,0,2]);assert.ok(record.cost.allowanceUnits.unknown>0);assert.equal(record.cost.allowanceStatus,'partly-unresolved','Allowance units with only an estimate stay unresolved, apart from dollars.');
    assert.ok(record.timeline.some(e=>e.kind==='dispatched'&&e.taskId===item.author.taskId));assert.ok(record.timeline.some(e=>e.kind==='case-work-item'));
    assert.equal(record.implementation.allowedBranch,'agent/'+record.caseId);assert.equal(record.retention.imageryInRecord,false);
  }
  const edge=records.find(r=>r.category==='edge-fit-drift');
  assert.ok(edge.region.features.some(f=>f.kind==='expected-edge')&&edge.region.features.some(f=>f.kind==='traced-edge'),'The edge question outlines the analytic and traced edges.');
  // stored in the ledger; a later run of the same failure is the same case, with both runs listed
  assert.equal(listCaseRecords(store).length,records.length);
  const again=await recordCaseWork({store,caseWork,generated,outputDir,run:{...run,runId:'4243'}});
  assert.equal(listCaseRecords(store).length,records.length);assert.deepEqual(again.records[0].runs.map(r=>r.runId),['4242','4243']);
  assert.equal(again.records[0].owner.dueAt,records[0].owner.dueAt,'The due date is kept from the first sighting.');
});

test('a human correction records who, when, what changed and why, and overrides the derived outcome',async t=>{
  const {store,outputDir,generated,caseWork,run}=await pipeline(t);
  const [first]=(await recordCaseWork({store,caseWork,generated,outputDir,run})).records;
  assert.throws(()=>correctCaseRecord(store,{caseId:first.caseId,by:'owner',reason:'',changes:{outcome:'accepted'}}),{code:'CASE_CORRECTION_REASON'});
  assert.throws(()=>correctCaseRecord(store,{caseId:first.caseId,by:'owner',reason:'x',changes:{proposal:{}}}),{code:'CASE_CORRECTION_FIELDS'});
  assert.throws(()=>correctCaseRecord(store,{caseId:first.caseId,by:'owner',reason:'x',changes:{outcome:'approved'}}),{code:'CASE_CORRECTION_OUTCOME'});
  const corrected=correctCaseRecord(store,{caseId:first.caseId,by:'Musab',reason:'Same failure is already covered by an existing regression; closing.',
    changes:{outcome:'closed-as-experiment'},now:()=>Date.parse('2026-12-01T09:00:00Z')});
  assert.deepEqual(corrected.humanCorrections,[{by:'Musab',at:'2026-12-01T09:00:00.000Z',changes:{outcome:{from:'needs-human',to:'closed-as-experiment'}},reason:'Same failure is already covered by an existing regression; closing.'}]);
  assert.equal(corrected.outcome.outcome,'closed-as-experiment');assert.equal(corrected.outcome.by,'Musab');assert.equal(corrected.owner.dueAt,null);
  assert.ok(corrected.timeline.some(e=>e.kind==='human-correction'&&e.by==='Musab'));
  // a correction survives a later rebuild of the same case
  await recordCaseWork({store,caseWork,generated,outputDir,run:{...run,runId:'5000'}});
  assert.equal(getCaseRecord(store,first.caseId).outcome.outcome,'closed-as-experiment');
  const region={frame:'source-pixels',units:'px',box:[1,2,30,40],polygon:[[1,2],[30,2],[30,40],[1,40]]};
  assert.deepEqual(correctCaseRecord(store,{caseId:first.caseId,by:'Musab',reason:'Tighter box',changes:{region}}).region,region);
});

test('outcomes are derived without ever accepting a model result automatically',()=>{
  assert.deepEqual(deriveOutcome({author:{contractValidated:false,code:'METRIC_CLAIMS_MISMATCH'}}),{outcome:'rejected',reason:'METRIC_CLAIMS_MISMATCH'});
  assert.equal(deriveOutcome({author:{contractValidated:true},review:null,disagreement:{status:'no-independent-review'}}).reason,'NO_INDEPENDENT_REVIEW');
  assert.deepEqual(deriveOutcome({author:{contractValidated:true},review:{available:true},disagreement:{status:'agree'}}),{outcome:'needs-human',reason:'AWAITING_OWNER_ACCEPTANCE'});
  const d=disagreementOf({decision:'pass',metricClaims:{'metrics.attempted':1}},{available:true,peerReview:{decision:'pass'},metricClaims:{'metrics.attempted':2}},{diagnosticPass:false});
  assert.deepEqual(d.fields.map(f=>f.field),['decision-vs-deterministic-check','metricClaims.metrics.attempted']);
});

test('cost keeps settled, reserved and unknown separate',t=>{
  const dir=mkdtempSync(join(tmpdir(),'roof-case-cost-')),store=new OrgStore(join(dir,'s'));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
  store.setControl('running');const limits={requestLimit:8,maxUsd:3,hourUsd:3,dayUsd:3,weekUsd:20,monthUsd:80};
  const task=id=>({schemaVersion:1,id,role:'engineering',actorId:'a',sourceRevision:'r',datasetRevision:'d',candidateHash:'d'.repeat(64),policyVersion:'p',inputHashes:['d'.repeat(64)]});
  store.enqueue(task('t1'));let lease=store.claim('w');let a=store.reserve('t1','w',lease.fence,{usd:.2,...limits});store.dispatch(a,'w',lease.fence);store.settle(a,'w',lease.fence,{reportedUsd:.0123});
  a=store.reserve('t1','w',lease.fence,{usd:.5,...limits});store.dispatch(a,'w',lease.fence);store.settle(a,'w',lease.fence,{reportedUsd:null});
  const cost=caseCost(store,['t1']);
  assert.deepEqual([cost.requests,cost.settledUsd,cost.reservedUsd,cost.unknownUsd,cost.unknownRequests,cost.status],[2,.0123,0,.5,1,'partly-unresolved']);
});

test('the public journal carries no customer data: a real-property case publishes seven fields only',()=>{
  const real={schema:'roof-case-record-v1',caseId:'case-'+'a'.repeat(24),dedupeHash:'b'.repeat(64),category:'edge-fit-drift',
    source:googleSolarSource({rasterSha256:'c'.repeat(64),imageryDate:'2024-05-01',bbox:[-122.1,37.1,-122.0,37.2],width:400,height:400}),
    region:{frame:'source-pixels',units:'px',box:[1,1,9,9],polygon:[[1,1],[9,1],[9,9]]},proposal:{model:'free/x',promptTemplateId:'organization-v2-compact',summary:'mentions 12 Example Street'},
    review:{model:'free/y'},runs:[{runId:'9',attempt:1,workflow:'roof-cloud.yml',sourceRevision:'f'.repeat(40),repository:'o/r'}],
    cost:{settledUsd:0,reservedUsd:0,unknownUsd:0,unknownRequests:0,requests:2},outcome:{outcome:'needs-human'}};
  const row=publicCaseRecord(real);
  assert.deepEqual(Object.keys(row).sort(),[...PUBLIC_REAL_PROPERTY_FIELDS].sort());assert.ok(!JSON.stringify(row).includes('Example Street')&&!JSON.stringify(row).includes('37.1'));
  assert.deepEqual(Object.keys(sanitizePublicCase(row)).sort(),[...PUBLIC_REAL_PROPERTY_FIELDS].sort());
  const exported=exportCaseRecords([real]);assert.deepEqual(Object.keys(exported.records[0]).sort(),[...PUBLIC_REAL_PROPERTY_FIELDS].sort(),'The run export also reduces real-property records.');
  assert.equal(sanitizePublicCase({...row,caseId:'../main'}),null);assert.equal(sanitizePublicCase({...row,outcome:'approved'}),null);
  assert.equal(sanitizePublicCase({...row,sourceKind:'synthetic',authorModel:'<script>',seed:-1}).authorModel,null);
});

test('retention: a record can never carry imagery',async t=>{
  assert.throws(()=>assertNoImagery({crop:'data:image/png;base64,AAAA'}),{code:'CASE_RECORD_IMAGERY'});
  assert.throws(()=>assertNoImagery({pixels:new Uint8Array(4)}),{code:'CASE_RECORD_IMAGERY'});
  assert.throws(()=>assertNoImagery({blob:'A'.repeat(5000)}),{code:'CASE_RECORD_IMAGERY'});
  const dir=mkdtempSync(join(tmpdir(),'roof-case-ret-')),store=new OrgStore(join(dir,'s'));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
  assert.throws(()=>upsertCaseRecord(store,{caseId:'case-'+'a'.repeat(24),dedupeHash:'b'.repeat(64),source:{kind:'uploaded-image',thumbnail:'data:image/jpeg;base64,/9j/'}}),{code:'CASE_RECORD_IMAGERY'});
  assert.equal(RETENTION.cropCacheMaxDays,14);
});

// Writes the synthetic sample export the local audit viewer on main is tested and screenshotted with:
// CASE_RECORD_SAMPLE=path/to/sample-case-records.json node --test organization/case-record.test.mjs
test('sample export for the local audit viewer',{skip:!process.env.CASE_RECORD_SAMPLE},async t=>{
  const {store,outputDir,generated,caseWork,run}=await pipeline(t),at=Date.parse('2026-11-30T15:00:00Z');
  const {records}=await recordCaseWork({store,caseWork,generated,outputDir,run,now:()=>at});
  correctCaseRecord(store,{caseId:records[0].caseId,by:'repository-owner',reason:'Sample correction: the extra segment is covered by an existing regression fixture.',
    changes:{outcome:'closed-as-experiment'},now:()=>at+3600000});
  const {writeFileSync}=await import('node:fs');
  writeFileSync(process.env.CASE_RECORD_SAMPLE,JSON.stringify(exportCaseRecords(listCaseRecords(store),{run,now:()=>at+7200000}),null,2)+'\n');
});
