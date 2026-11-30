// One owned case record per model proposal (review RM-10, cost fields RM-09). A reviewer can follow a published result to
// its evidence: the failing input and its source identity, the region of the source the proposal is about, the exact
// model, prompt template and prompt hash, the deterministic checks, the independent reviewer's verdict and where it
// differs, any human correction, the cost (settled, reserved and unknown kept apart), the owner, the due date and the
// timeline. Records are built from what the ledger already holds and stored beside it in the same SQLite file.
//
// Retention: a record never holds imagery. It names its source by hash, seed and generator; synthetic images are
// regenerated from the seed when a viewer needs them, and real imagery is only ever shown from a local crop cache that
// deletes images after at most 14 days (tools/audit/crop-cache.mjs on main). assertNoImagery() enforces the first half.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,lstatSync,realpathSync,mkdirSync} from 'node:fs';
import {resolve,relative,isAbsolute,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ROLE_PAYLOAD_CONTRACTS} from './contracts.mjs';

export const CASE_RECORD_SCHEMA='roof-case-record-v1';
export const OUTCOMES=Object.freeze(['accepted','rejected','needs-human','closed-as-experiment']);
export const RETENTION=Object.freeze({imageryInRecord:false,cropCacheMaxDays:14,
  rule:'No image bytes are stored in a case record or the ledger. Synthetic sources are regenerated from seed and generator on demand. Real imagery is shown only from a local crop cache that deletes each crop at most 14 days after it was written.'});
const CORRECTABLE=Object.freeze(['outcome','assignee','dueAt','region','category']);
const SHA=/^[a-f0-9]{64}$/,CASE_ID=/^case-[a-f0-9]{24}$/,MAX_RECORD=256*1024;
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
  return value;
}
const sha256=value=>createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(canonical(value))).digest('hex');
// The exact digest case-work-packets.mjs uses for caseHash (workflow.mjs digest: JSON.stringify without sorting).
const plainDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const iso=ms=>Number.isFinite(ms)?new Date(ms).toISOString():null;
const usd=n=>Math.round(n*1e6)/1e6;
const clip=(value,max)=>typeof value==='string'?value.slice(0,max):null;
const round=n=>Math.round(n*100)/100;

/** Dedupe key: the failing input's identity plus the task contract. The same failure asked the same question is one case. */
export function caseIdentity({inputIdentity,contract}){
  if(!inputIdentity||typeof inputIdentity!=='object'||!contract||typeof contract!=='object')fail('CASE_IDENTITY_INVALID','Input identity and task contract are required');
  const dedupeHash=sha256({inputIdentity,contract});
  return {caseId:'case-'+dedupeHash.slice(0,24),dedupeHash};
}

// ---------- source identity: what the proposal was about, by hash, never by bytes
function renderArgs(fixture){
  const pitch=fixture.riseIn12/12;
  return [{cx:0,cy:0,th:fixture.rotationDeg*Math.PI/180,L:fixture.lengthM,W:fixture.widthM,kind:fixture.kind,s:pitch,sEnd:pitch,eaveZ:3},fixture.options];
}
/** Regenerates a synthetic source exactly as bench/edge-validation.mjs evaluate() rendered it (loaded lazily: bench deps). */
export async function renderSyntheticFixture(fixture){
  const {render,rng}=await import('../bench/synth.mjs');
  const [wing,options]=renderArgs(fixture);
  return render([wing],rng(fixture.seed),options);
}
export function syntheticRasterSha256(scene){
  const hash=createHash('sha256');
  for(const data of [scene.dsm,scene.mask,...scene.rgb])hash.update(Buffer.from(data.buffer,data.byteOffset,data.byteLength));
  return hash.digest('hex');
}
export async function syntheticSource(fixture,{inputHash,generatorVersion,generatorSourceSha256,batchSeed=null}){
  if(!fixture||!Number.isInteger(fixture.seed)||!SHA.test(inputHash||'')||!SHA.test(generatorSourceSha256||''))fail('CASE_SOURCE_INVALID','A synthetic source needs its fixture seed, raster hash and generator hash');
  const scene=await renderSyntheticFixture(fixture),regenerated=syntheticRasterSha256(scene);
  return {kind:'synthetic',fixtureId:fixture.id,propertyGroup:fixture.propertyGroup,split:fixture.split,seed:fixture.seed,batchSeed,
    generatorVersion,generatorSourceSha256,renderer:'bench/synth.mjs render() via bench/edge-validation.mjs evaluate()',
    fixture:{kind:fixture.kind,difficulty:fixture.difficulty,widthM:fixture.widthM,lengthM:fixture.lengthM,riseIn12:fixture.riseIn12,
      rotationDeg:fixture.rotationDeg,options:fixture.options,scaleMPerPixel:fixture.scaleMPerPixel},
    rasterSha256:inputHash,regeneratedRasterSha256:regenerated,regeneratedMatches:regenerated===inputHash,
    grid:{E0:scene.E0,N0:scene.N0,px:scene.px,width:scene.w,height:scene.h,axes:'x east, y south; origin at the top-left pixel corner'}};
}
/** A Google Solar raster: identity only (layer hashes, imagery date, bounding box). */
export function googleSolarSource({rasterSha256,layerSha256={},imageryDate,bbox,width,height}){
  if(!SHA.test(rasterSha256||'')||!/^\d{4}-\d{2}-\d{2}$/.test(imageryDate||'')||!Array.isArray(bbox)||bbox.length!==4||!bbox.every(Number.isFinite)||
    !Number.isSafeInteger(width)||!Number.isSafeInteger(height)||Object.values(layerSha256).some(v=>!SHA.test(v)))fail('CASE_SOURCE_INVALID','A Google Solar source needs a raster hash, imagery date, bbox and size');
  return {kind:'google-solar',rasterSha256,layerSha256,imageryDate,bbox,grid:{width,height,axes:'raster pixels; origin at the top-left pixel corner'}};
}
export function uploadedImageSource({imageSha256,mimeType,width,height}){
  if(!SHA.test(imageSha256||'')||!['image/png','image/jpeg'].includes(mimeType)||!Number.isSafeInteger(width)||!Number.isSafeInteger(height))fail('CASE_SOURCE_INVALID','An uploaded image source needs its hash, type and size');
  return {kind:'uploaded-image',imageSha256,mimeType,grid:{width,height,axes:'image pixels; origin at the top-left pixel corner'}};
}

// ---------- region: the pixel box (and features) of the source the proposal is about
// The issue codes each case-work question is about (case-record.test.mjs checks them against case-work-queue QUESTIONS).
export const QUESTION_CODES=Object.freeze({
  'edge-fit-drift':['EDGE_LENGTH_OUTSIDE_DIAGNOSTIC_TOLERANCE','EDGE_CORRESPONDENCE_OUTSIDE_TOLERANCE'],
  'spurious-roof-segment':['EXTRAEDGES'],
  'facet-topology':['FACET_COUNT_MISMATCH','FACET_CORRESPONDENCE_OUTSIDE_TOLERANCE','REUSED_PREDICTED_FACET','MISSING_OR_DUPLICATE_EDGE','EDGE_TYPE_MISMATCH','MISSEDFACETS','EXTRAFACETS','MISSEDEDGES'],
  'sloped-area-fit':['AREA_OUTSIDE_DIAGNOSTIC_TOLERANCE'],
  'trace-failure':['TRACE_ERROR']});
const NAMES_EDGE=new Set(['EDGE_LENGTH_OUTSIDE_DIAGNOSTIC_TOLERANCE','EDGE_CORRESPONDENCE_OUTSIDE_TOLERANCE','MISSING_OR_DUPLICATE_EDGE','EDGE_TYPE_MISMATCH']);
function vertices(fixture){
  const l=fixture.lengthM/2,w=fixture.widthM/2,r=fixture.kind==='hip'?l-w:l,th=fixture.rotationDeg*Math.PI/180;
  const at=([u,v])=>[u*Math.cos(th)-v*Math.sin(th),u*Math.sin(th)+v*Math.cos(th)];
  return {A:at([-l,-w]),B:at([l,-w]),C:at([l,w]),D:at([-l,w]),X:at([-r,0]),Y:at([r,0])};
}
/** The pixel box of the generated raster that the question is about, with the expected (analytic), traced and extra
 *  edges named by its issues. Edge-less questions (area, facets, trace failure) cover the whole roof footprint. */
export function syntheticRegion({fixture,grid,questionId,issues=[],evaluation={}}){
  const px=([E,N])=>[round((E-grid.E0)/grid.px),round((grid.N0-N)/grid.px)],v=vertices(fixture),features=[];
  const family=String(questionId).replace(/:v\d+$/,''),own=new Set(QUESTION_CODES[family]||[]),relevant=issues.filter(i=>own.has(i?.code));
  const edgeIds=new Set(relevant.filter(i=>NAMES_EDGE.has(i.code)).map(i=>typeof i.detail==='string'?i.detail:i.detail?.edge).filter(id=>/^[A-DXY]{2}$/.test(id||'')));
  for(const id of [...edgeIds].sort()){
    features.push({kind:'expected-edge',id,line:[px(v[id[0]]),px(v[id[1]])]});
    const match=(evaluation.edgeMatches||[]).find(m=>m.truthId===id);
    if(Array.isArray(match?.predictedLineM)&&match.predictedLineM.length>=2)features.push({kind:'traced-edge',id,line:match.predictedLineM.map(px),predictedType:match.predictedType??null});
  }
  for(const issue of relevant)if(issue.code==='EXTRAEDGES'&&Array.isArray(issue.detail))for(const edge of issue.detail)
    if(edge?.type!=='obstruction'&&Array.isArray(edge?.lineM)&&edge.lineM.length>=2)features.push({kind:'extra-edge',id:'extra-'+edge.index,line:edge.lineM.map(px),predictedType:edge.type??null});
  if(!features.length||['facet-topology','sloped-area-fit','trace-failure'].includes(family))features.push({kind:'footprint',id:'ABCD',polygon:['A','B','C','D'].map(k=>px(v[k]))});
  const points=features.flatMap(f=>f.line||f.polygon),pad=10;
  const box=[Math.max(0,Math.floor(Math.min(...points.map(p=>p[0]))-pad)),Math.max(0,Math.floor(Math.min(...points.map(p=>p[1]))-pad)),
    Math.min(grid.width,Math.ceil(Math.max(...points.map(p=>p[0]))+pad)),Math.min(grid.height,Math.ceil(Math.max(...points.map(p=>p[1]))+pad))];
  return validateRegion({frame:'source-pixels',units:'px',box,polygon:[[box[0],box[1]],[box[2],box[1]],[box[2],box[3]],[box[0],box[3]]],
    features,questionCodes:[...own],issueCodes:[...new Set(relevant.map(i=>i.code))].sort()});
}
export function validateRegion(region){
  const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
  if(!region||region.frame!=='source-pixels'||!Array.isArray(region.box)||region.box.length!==4||!region.box.every(Number.isFinite)||
    region.box[2]<=region.box[0]||region.box[3]<=region.box[1]||!Array.isArray(region.polygon)||region.polygon.length<3||!region.polygon.every(point)||
    (region.features!==undefined&&(!Array.isArray(region.features)||region.features.length>50||region.features.some(f=>!(f.line||f.polygon)||!(f.line||f.polygon).every(point)))))
    fail('CASE_REGION_INVALID','A region is a pixel box and polygon in source coordinates');
  return region;
}

// ---------- the proposal, the reviewer, their disagreement
function readJSON(store,hash){if(!SHA.test(hash||''))return null;try{return JSON.parse(store.readArtifact(hash));}catch{return null;}}
const routeOf=model=>typeof model==='string'&&model.startsWith('free/')?'free':'paid';
function taskBody(store,taskId){const row=store.db.prepare('SELECT body FROM tasks WHERE id=?').get(taskId);return row?JSON.parse(row.body):null;}
function stageRecord(store,row,assigned){
  if(!row)return null;
  const response=readJSON(store,row.resultHash),result=response?.result||null,execution=response?.execution||row.execution||null,task=taskBody(store,row.taskId);
  const recorded=SHA.test(execution?.renderedPromptSha256||'');
  return {taskId:row.taskId,model:row.model,route:routeOf(row.model),billingTier:execution?.billingTier??null,family:assigned?.family??null,
    status:row.status,attempted:row.attempted===true,contractValidated:row.primaryValidated===true,code:row.code??null,
    available:Boolean(result),decision:result?.decision??row.decision??null,summary:clip(result?.summary??row.summary,600),
    payload:result?.payload??null,findings:(result?.findings||[]).slice(0,20).map(f=>({code:clip(f.code,100),severity:f.severity,message:clip(f.message,600),evidence:(f.evidence||[]).slice(0,4).map(e=>clip(e,200))})),
    metricClaims:result?.metricClaims??null,peerReview:result?.peerReview?{taskId:result.peerReview.taskId,decision:result.peerReview.decision,findings:result.peerReview.findings.slice(0,10).map(f=>clip(f,600))}:null,
    promptTemplateId:execution?.promptTemplateId??execution?.promptVersion??null,renderedPromptSha256:recorded?execution.renderedPromptSha256:null,
    promptHashStatus:recorded?'recorded-at-dispatch':'not recorded: dispatched by a source revision before prompt hashing',
    contract:task?{policyVersion:task.policyVersion,datasetRevision:task.datasetRevision,schemaVersion:task.schemaVersion,role:task.role,
      payloadContractSha256:sha256(ROLE_PAYLOAD_CONTRACTS[task.role]||'')}:null,
    requestId:clip(execution?.requestId,200),resultSha256:SHA.test(row.resultHash||'')?row.resultHash:null,rawResponseSha256:SHA.test(row.rawResponseHash||'')?row.rawResponseHash:null};
}
/** Which fields the independent reviewer (and the deterministic checks) disagree on. */
export function disagreementOf(author,review,checks){
  const fields=[];
  if(author?.decision==='pass'&&checks?.diagnosticPass===false)fields.push({field:'decision-vs-deterministic-check',author:'pass',check:'diagnostic failure'});
  if(!review?.available||!review.peerReview)return {status:'no-independent-review',fields};
  if(author.decision!==review.peerReview.decision)fields.push({field:'decision',author:author.decision,reviewer:review.peerReview.decision});
  const a=author.metricClaims||{},b=review.metricClaims||{};
  for(const key of [...new Set([...Object.keys(a),...Object.keys(b)])].sort())if(a[key]!==b[key])fields.push({field:'metricClaims.'+key,author:a[key]??null,reviewer:b[key]??null});
  return {status:fields.length?'disagree':'agree',fields};
}

// ---------- cost, timeline, outcome
export function caseCost(store,taskIds){
  const attempts=taskIds.flatMap(id=>store.ledger(id).attempts),allowances=taskIds.flatMap(id=>store.allowanceLedger(id).attempts);
  const sum=(rows,key)=>rows.reduce((total,row)=>total+(row[key]??0),0),unknown=rows=>rows.filter(r=>['dispatched','unknown'].includes(r.state));
  const settled=attempts.filter(a=>a.state==='settled'),reserved=attempts.filter(a=>a.state==='reserved');
  return {requests:attempts.length,settledUsd:usd(sum(settled,'reported_usd')),reservedUsd:usd(sum(reserved,'charged_usd')),
    unknownUsd:usd(sum(unknown(attempts),'charged_usd')),unknownRequests:unknown(attempts).length,
    allowanceUnits:{settled:sum(allowances.filter(a=>a.state==='settled'),'charged_units'),reserved:sum(allowances.filter(a=>a.state==='reserved'),'charged_units'),
      unknown:sum(unknown(allowances),'charged_units')},
    status:!attempts.length?'no-requests':unknown(attempts).length||reserved.length?'partly-unresolved':'settled',
    allowanceStatus:!allowances.length?'no-allowance-requests':unknown(allowances).length||allowances.some(a=>a.state==='reserved')?'partly-unresolved':'settled',
    note:'Dollars and subscription allowance units are reported separately. Settled is provider-reported; reserved is held for requests not yet sent; unknown is the conservative hold on sent requests whose charge was never reported.'};
}
const TIMELINE_KINDS=new Set(['queued','leased','reserved','dispatched','settled','unknown','finished','retry-scheduled','operator-retry','recovered','cancelled','case-work-undispatched-quarantined','hold-reconciled']);
function timelineOf(store,taskIds,workId){
  const rows=taskIds.flatMap(taskId=>store.events(taskId).filter(e=>TIMELINE_KINDS.has(e.kind)).map(e=>({seq:e.seq,at:iso(e.created),kind:e.kind,taskId,
    ...(e.detail?.status?{status:e.detail.status}:{}),...(e.detail?.attemptId?{attemptId:e.detail.attemptId}:{})})));
  for(const e of store.events().filter(e=>['case-work-item','case-work-assigned','case-work-review-assigned'].includes(e.kind)&&e.detail?.workId===workId))rows.push({seq:e.seq,at:iso(e.created),kind:e.kind});
  return rows.sort((a,b)=>a.seq-b.seq).map(({seq,...row})=>row);
}
/** No model result is ever accepted automatically: acceptance, and closing as an experiment, are human decisions. */
export function deriveOutcome({author,review,disagreement}){
  if(!author?.contractValidated)return {outcome:'rejected',reason:author?.code||'PROPOSAL_FAILED_DETERMINISTIC_CHECKS'};
  if(!review?.available)return {outcome:'needs-human',reason:'NO_INDEPENDENT_REVIEW'};
  if(disagreement.status!=='agree')return {outcome:'needs-human',reason:'REVIEWER_DISAGREES'};
  return {outcome:'needs-human',reason:'AWAITING_OWNER_ACCEPTANCE'};
}

// ---------- the ledger table (a migration: new tables only, the existing schema version stays 1)
export function migrateCaseRecords(store){
  store.db.exec(`CREATE TABLE IF NOT EXISTS case_records (case_id TEXT PRIMARY KEY, dedupe_hash TEXT NOT NULL UNIQUE, source_kind TEXT NOT NULL,
      record TEXT NOT NULL, record_sha256 TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS case_corrections (seq INTEGER PRIMARY KEY AUTOINCREMENT, case_id TEXT NOT NULL REFERENCES case_records(case_id),
      actor TEXT NOT NULL, at INTEGER NOT NULL, changes TEXT NOT NULL, reason TEXT NOT NULL);
    INSERT OR IGNORE INTO settings(key,value) VALUES ('caseRecordSchema','1');`);
}
/** Rejects anything that could carry image bytes: data URIs, typed arrays, long opaque strings, oversized records. */
export function assertNoImagery(record){
  const visit=(value,path)=>{
    if(ArrayBuffer.isView(value)||value instanceof ArrayBuffer)fail('CASE_RECORD_IMAGERY','Binary data at '+path);
    if(typeof value==='string'&&(/^data:/i.test(value)||value.length>2000))fail('CASE_RECORD_IMAGERY','A long or data-URI string at '+path+' could carry imagery');
    if(value&&typeof value==='object')for(const [key,item] of Object.entries(value))visit(item,path+'.'+key);
  };
  visit(record,'record');
  if(Buffer.byteLength(JSON.stringify(record))>MAX_RECORD)fail('CASE_RECORD_LIMIT','A case record exceeds 256 KiB');
  return record;
}
function corrections(store,caseId){
  return store.db.prepare('SELECT * FROM case_corrections WHERE case_id=? ORDER BY seq').all(caseId).map(r=>({by:r.actor,at:iso(r.at),changes:JSON.parse(r.changes),reason:r.reason}));
}
function effective(store,base){
  const record=structuredClone(base),list=corrections(store,record.caseId);
  for(const correction of list)for(const [field,change] of Object.entries(correction.changes)){
    if(field==='outcome'){record.outcome={outcome:change.to,reason:'HUMAN_DECISION',by:correction.by,at:correction.at};if(change.to!=='needs-human')record.owner.dueAt=null;}
    else if(field==='assignee'||field==='dueAt')record.owner[field]=change.to;
    else record[field]=change.to;
  }
  record.humanCorrections=list;
  record.timeline=[...record.timeline,...list.map(c=>({at:c.at,kind:'human-correction',by:c.by,fields:Object.keys(c.changes)}))].sort((a,b)=>String(a.at).localeCompare(String(b.at)));
  return record;
}
export function getCaseRecord(store,caseId){
  migrateCaseRecords(store);
  const row=store.db.prepare('SELECT record FROM case_records WHERE case_id=?').get(caseId);
  return row?effective(store,JSON.parse(row.record)):null;
}
export function listCaseRecords(store){
  migrateCaseRecords(store);
  return store.db.prepare('SELECT case_id FROM case_records ORDER BY created,case_id').all().map(r=>getCaseRecord(store,r.case_id));
}
export function upsertCaseRecord(store,record,{now=Date.now}={}){
  migrateCaseRecords(store);assertNoImagery(record);
  if(!CASE_ID.test(record.caseId||'')||!SHA.test(record.dedupeHash||''))fail('CASE_RECORD_INVALID','Case id and dedupe hash are required');
  return store.transaction(()=>{
    const old=store.db.prepare('SELECT record,created FROM case_records WHERE case_id=?').get(record.caseId);
    let merged=record;
    if(old){
      const prior=JSON.parse(old.record),key=r=>r.runId+'/'+r.attempt;
      const runs=[...prior.runs,...record.runs.filter(r=>!prior.runs.some(p=>key(p)===key(r)))];
      const priorProposals=[...(prior.priorProposals||[])];
      if(prior.workId!==record.workId)priorProposals.push({workId:prior.workId,measurementIdentityHash:prior.measurementIdentityHash,authorModel:prior.proposal?.model??null,
        decision:prior.proposal?.decision??null,resultSha256:prior.proposal?.resultSha256??null,outcome:prior.outcome?.outcome??null});
      merged={...record,firstSeenAt:prior.firstSeenAt,runs,priorProposals,owner:{...record.owner,dueAt:prior.owner?.dueAt??record.owner.dueAt}};
      assertNoImagery(merged);
    }
    const text=JSON.stringify(merged);
    store.db.prepare(`INSERT INTO case_records(case_id,dedupe_hash,source_kind,record,record_sha256,created,updated) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(case_id) DO UPDATE SET record=excluded.record,record_sha256=excluded.record_sha256,updated=excluded.updated`)
      .run(merged.caseId,merged.dedupeHash,merged.source.kind,text,sha256(text),old?.created??now(),now());
    store.event(null,'case-record-written',{caseId:merged.caseId,recordSha256:sha256(text)});
    return getCaseRecord(store,merged.caseId);
  });
}
/** A human correction: who, when, which fields changed from what to what, and why. Append-only. */
export function correctCaseRecord(store,{caseId,by,reason,changes,now=Date.now}={}){
  if(!CASE_ID.test(caseId||''))fail('CASE_ID_INVALID','A case id is required');
  if(typeof by!=='string'||!/^[A-Za-z0-9][A-Za-z0-9 _.@-]{0,99}$/.test(by))fail('CASE_CORRECTION_ACTOR','The person making the correction must be named');
  if(typeof reason!=='string'||!reason.trim()||reason.length>2000)fail('CASE_CORRECTION_REASON','A bounded reason is required');
  if(!changes||typeof changes!=='object'||!Object.keys(changes).length||Object.keys(changes).some(k=>!CORRECTABLE.includes(k)))fail('CASE_CORRECTION_FIELDS','Only '+CORRECTABLE.join(', ')+' can be corrected');
  if('outcome' in changes&&!OUTCOMES.includes(changes.outcome))fail('CASE_CORRECTION_OUTCOME','Outcome must be one of '+OUTCOMES.join(', '));
  if('dueAt' in changes&&changes.dueAt!==null&&!Number.isFinite(Date.parse(changes.dueAt)))fail('CASE_CORRECTION_DUE','A due date must be an ISO date or null');
  if('assignee' in changes&&changes.assignee!==null&&(typeof changes.assignee!=='string'||changes.assignee.length>100))fail('CASE_CORRECTION_ASSIGNEE','An assignee is a short name or null');
  if('category' in changes&&(typeof changes.category!=='string'||!/^[a-z0-9-]{1,60}$/.test(changes.category)))fail('CASE_CORRECTION_CATEGORY','A category is a short slug');
  if('region' in changes)validateRegion(changes.region);
  const current=getCaseRecord(store,caseId);if(!current)fail('CASE_MISSING','No case record has this id');
  const valueOf=field=>field==='outcome'?current.outcome.outcome:field==='assignee'||field==='dueAt'?current.owner[field]:current[field];
  const diff=Object.fromEntries(Object.entries(changes).map(([field,to])=>[field,{from:valueOf(field)??null,to}]));
  assertNoImagery(diff);
  store.transaction(()=>{store.db.prepare('INSERT INTO case_corrections(case_id,actor,at,changes,reason) VALUES (?,?,?,?,?)').run(caseId,by,now(),JSON.stringify(diff),reason);
    store.event(null,'case-record-corrected',{caseId,by,fields:Object.keys(diff)});});
  return getCaseRecord(store,caseId);
}

// ---------- building records from one run's case work
/** Reads a generated case artifact only when its bytes match the hash the run recorded (as case-work-packets does). */
function caseArtifact(outputDir,entry){
  if(!entry||typeof entry.path!=='string'||!SHA.test(entry.sha256||''))fail('CASE_RECORD_ARTIFACT_INVALID','Case artifact manifest entry is invalid');
  const root=realpathSync(outputDir),file=resolve(root,entry.path),rel=relative(root,file);
  if(!rel||rel.startsWith('..')||isAbsolute(rel)||realpathSync(file)!==file||!lstatSync(file).isFile())fail('CASE_RECORD_ARTIFACT_INVALID','Case artifact path is outside the run output');
  const bytes=readFileSync(file);if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)fail('CASE_RECORD_ARTIFACT_HASH','Case artifact bytes differ from the recorded hash');
  return JSON.parse(bytes);
}
export function runContext(env=process.env,{sourceRevision}={}){
  return {runId:/^\d+$/.test(env.GITHUB_RUN_ID||'')?env.GITHUB_RUN_ID:'local',attempt:/^\d+$/.test(env.GITHUB_RUN_ATTEMPT||'')?Number(env.GITHUB_RUN_ATTEMPT):1,
    workflow:env.GITHUB_ACTIONS==='true'?(env.ROOF_CLOUD_PUBLIC_WORKFLOW||'roof-cloud.yml'):'local',repository:env.GITHUB_REPOSITORY||null,sourceRevision:sourceRevision||null};
}
export async function recordCaseWork({store,caseWork,generated,outputDir,run,now=Date.now,assignee='repository-owner',dueDays=7}={}){
  if(!store||!caseWork||!Array.isArray(caseWork.workItems)||!generated||!Array.isArray(generated.cases)||!outputDir||!run)fail('CASE_RECORD_INPUT','Store, case work, generated cases, output directory and run are required');
  migrateCaseRecords(store);
  const cases=new Map(generated.cases.map(c=>[c.id,c])),records=[],skipped=[];
  for(const item of caseWork.workItems){
    if(!item.author?.attempted){skipped.push({workId:item.workId,state:item.state,reason:'NO_PROPOSAL_DISPATCHED'});continue;}
    const generatedCase=cases.get(item.caseId);if(!generatedCase){skipped.push({workId:item.workId,state:item.state,reason:'CASE_NOT_IN_THIS_RUN'});continue;}
    const stored=caseArtifact(outputDir,generatedCase.artifacts?.case);
    if(plainDigest({fixture:stored.fixture,inputHash:stored.inputHash})!==item.caseHash)fail('CASE_RECORD_BINDING_INVALID','The generated case does not hash to the work item case identity');
    const source=await syntheticSource(stored.fixture,{inputHash:stored.inputHash,generatorVersion:generated.generatorVersion,generatorSourceSha256:generated.generatorSourceSha256,batchSeed:generated.seed});
    const region=syntheticRegion({fixture:stored.fixture,grid:source.grid,questionId:item.questionId,issues:stored.verification?.issues,evaluation:stored.evaluation});
    const assignment=item.assignment||{},author=stageRecord(store,item.author,assignment.author),review=stageRecord(store,item.reviewer,assignment.reviewer);
    const checks={diagnosticPass:stored.verification?.diagnosticPass??null,issueCodes:[...new Set((stored.verification?.issues||[]).map(i=>i.code))].sort(),
      policyVersion:stored.verification?.policyVersion??null,oracleVersion:stored.verification?.oracleVersion??null,
      proposalContract:author.contractValidated?'passed: schema, bound facts and evidence references':'failed: '+(author.code||'unknown'),
      reviewContract:review?(review.contractValidated?'passed':'failed: '+(review.code||'unknown')):'no review task',
      sourceRegenerated:source.regeneratedMatches?'regenerated raster matches the recorded hash':'regenerated raster differs from the recorded hash'};
    const disagreement=disagreementOf(author,review,checks),outcome=deriveOutcome({author,review,disagreement});
    const {caseId,dedupeHash}=caseIdentity({inputIdentity:{kind:'synthetic',caseHash:item.caseHash},contract:{protocol:caseWork.protocol,questionId:item.questionId}});
    const taskIds=[item.author?.taskId,item.reviewer?.taskId].filter(Boolean);
    const firstSeen=store.events().find(e=>e.kind==='case-work-item'&&e.detail?.workId===item.workId)?.created??now();
    records.push(upsertCaseRecord(store,{schema:CASE_RECORD_SCHEMA,caseId,dedupeHash,dedupeKey:{inputIdentity:{kind:'synthetic',caseHash:item.caseHash},contract:{protocol:caseWork.protocol,questionId:item.questionId}},
      category:String(item.questionId).replace(/:v\d+$/,''),tags:[stored.fixture.kind,stored.fixture.difficulty].filter(Boolean),
      workId:item.workId,measurementIdentityHash:item.measurementIdentityHash,firstSeenAt:iso(firstSeen),
      runs:[{...run,attempt:run.attempt,measurementSourceRevision:item.measurementSourceRevision,ledgerWorkflowId:assignment.workflowId??null,workState:item.state}],
      source,region,proposal:author,checks,review,disagreement,outcome,cost:caseCost(store,taskIds),
      owner:{assignee:outcome.outcome==='needs-human'?assignee:null,dueAt:outcome.outcome==='needs-human'?iso(firstSeen+dueDays*86400000):null},
      timeline:timelineOf(store,taskIds,item.workId),retention:RETENTION,
      implementation:{allowedBranch:'agent/'+caseId,gate:'.github/workflows/agent-change-gate.yml',releasedFix:false}},{now}));
  }
  return {records,skipped};
}

// ---------- exports: the full per-run file (private artifact) and the public journal subset
export function exportCaseRecords(records,{run,now=Date.now}={}){
  const all=records.map(record=>record.source.kind==='synthetic'?record:publicCaseRecord(record));
  return {schema:CASE_RECORD_SCHEMA+'-export',exportedAt:iso(now()),run:run??null,retention:RETENTION,
    note:'Records from a real property are exported with public fields only; their full records stay in the local ledger.',records:all};
}
const PUBLIC_REAL=Object.freeze(['caseId','category','model','promptVersion','run','cost','outcome']);
/** What may go to the public journal. Synthetic: identity, versions, verdicts and costs (no model text). Real: seven fields. */
export function publicCaseRecord(record){
  const run=record.runs?.at(-1)??null,publicRun=run?{runId:run.runId,attempt:run.attempt,workflow:run.workflow,sourceRevision:run.sourceRevision}:null;
  const cost=record.cost?{settledUsd:record.cost.settledUsd,reservedUsd:record.cost.reservedUsd,unknownUsd:record.cost.unknownUsd,unknownRequests:record.cost.unknownRequests,requests:record.cost.requests}:null;
  if(record.source?.kind!=='synthetic')return {caseId:record.caseId,category:record.category,model:record.proposal?.model??null,promptVersion:record.proposal?.promptTemplateId??null,
    run:publicRun,cost,outcome:record.outcome?.outcome??null};
  return {caseId:record.caseId,category:record.category,sourceKind:'synthetic',fixtureId:record.source.fixtureId,seed:record.source.seed,
    rasterSha256:record.source.rasterSha256,region:record.region?.box??null,authorModel:record.proposal?.model??null,reviewerModel:record.review?.model??null,
    promptVersion:record.proposal?.promptTemplateId??null,renderedPromptSha256:record.proposal?.renderedPromptSha256??null,
    reviewerVerdict:record.review?.peerReview?.decision??null,disagreementFields:(record.disagreement?.fields||[]).map(f=>f.field),
    run:publicRun,cost,outcome:record.outcome?.outcome??null,humanCorrections:(record.humanCorrections||[]).length};
}
/** Re-checks a public row read back from a cycle artifact before it is published (the publisher trusts no input). */
export function sanitizePublicCase(row){
  const model=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9/_.:-]{0,199}$/.test(v)?v:null,slug=v=>typeof v==='string'&&/^[a-z0-9-]{1,60}$/.test(v)?v:null;
  const version=v=>typeof v==="string"&&/^[A-Za-z0-9._:-]{1,80}$/.test(v)?v:null,money=v=>Number.isFinite(v)&&v>=0&&v<1e6?v:null,count=v=>Number.isSafeInteger(v)&&v>=0&&v<1e6?v:null,hash=v=>typeof v==='string'&&SHA.test(v)?v:null;
  if(!row||!CASE_ID.test(row.caseId||'')||!OUTCOMES.includes(row.outcome))return null;
  const run=row.run&&(/^\d+$/.test(row.run.runId)||row.run.runId==='local')?{runId:row.run.runId,attempt:count(row.run.attempt),workflow:['roof-cloud.yml','roof-monitor.yml','local'].includes(row.run.workflow)?row.run.workflow:null,
    sourceRevision:/^[a-f0-9]{40}$/.test(row.run.sourceRevision||'')?row.run.sourceRevision:null}:null;
  const cost=row.cost?{settledUsd:money(row.cost.settledUsd),reservedUsd:money(row.cost.reservedUsd),unknownUsd:money(row.cost.unknownUsd),unknownRequests:count(row.cost.unknownRequests),requests:count(row.cost.requests)}:null;
  if(row.sourceKind!=='synthetic')return {caseId:row.caseId,category:slug(row.category),model:model(row.model),promptVersion:version(row.promptVersion),run,cost,outcome:row.outcome};
  return {caseId:row.caseId,category:slug(row.category),sourceKind:'synthetic',fixtureId:typeof row.fixtureId==='string'&&/^[a-z0-9-]{1,40}$/.test(row.fixtureId)?row.fixtureId:null,
    seed:count(row.seed),rasterSha256:hash(row.rasterSha256),region:Array.isArray(row.region)&&row.region.length===4&&row.region.every(Number.isFinite)?row.region:null,
    authorModel:model(row.authorModel),reviewerModel:model(row.reviewerModel),promptVersion:version(row.promptVersion),renderedPromptSha256:hash(row.renderedPromptSha256),
    reviewerVerdict:['pass','revise','reject','needs-human'].includes(row.reviewerVerdict)?row.reviewerVerdict:null,
    disagreementFields:Array.isArray(row.disagreementFields)?row.disagreementFields.filter(f=>typeof f==='string'&&/^[A-Za-z0-9_.-]{1,120}$/.test(f)).slice(0,20):[],
    run,cost,outcome:row.outcome,humanCorrections:count(row.humanCorrections)};
}
export {PUBLIC_REAL as PUBLIC_REAL_PROPERTY_FIELDS};

// ---------- operator commands
async function main(){
  const [command,...rest]=process.argv.slice(2),arg=name=>{const i=rest.indexOf(name);return i<0?null:rest[i+1];};
  const sets=rest.flatMap((value,i)=>value==='--set'?[rest[i+1]]:[]);
  const {OrgStore}=await import('./store.mjs'),store=new OrgStore(resolve(arg('--state')||'.devcache/cloud-state'));
  try{
    if(command==='list')for(const r of listCaseRecords(store))console.log([r.caseId,r.category,r.outcome.outcome,r.owner.assignee||'-',r.owner.dueAt||'-',r.proposal?.model].join('\t'));
    else if(command==='show')console.log(JSON.stringify(getCaseRecord(store,arg('--case')),null,2));
    else if(command==='export'){
      const records=listCaseRecords(store).filter(r=>!arg('--run')||r.runs.some(x=>x.runId===arg('--run'))),out=resolve(arg('--out')||'case-records.json');
      mkdirSync(dirname(out),{recursive:true});writeFileSync(out,JSON.stringify(exportCaseRecords(records,{run:arg('--run')}),null,2)+'\n',{mode:0o600});console.log(out);
    }else if(command==='correct'){
      const changes=Object.fromEntries(sets.map(s=>{const i=s.indexOf('=');const key=s.slice(0,i),value=s.slice(i+1);return [key,key==='region'?JSON.parse(value):value==='null'?null:value];}));
      console.log(JSON.stringify(correctCaseRecord(store,{caseId:arg('--case'),by:arg('--by'),reason:arg('--reason'),changes}).humanCorrections.at(-1)));
    }else fail('CASE_RECORD_COMMAND','Commands: list, show --case ID, export [--run ID] --out FILE, correct --case ID --by NAME --reason TEXT --set field=value');
  }finally{store.close();}
}
if(process.argv[1]===fileURLToPath(import.meta.url))main().catch(error=>{console.error(error.code||'',error.message);process.exitCode=1;});
