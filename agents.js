'use strict';
(() => {
  const STATUS_URL='https://raw.githubusercontent.com/musabtheone11/roof-measure/roof-cloud-status/latest-status.json';
  const QUALIFICATION_URL='https://raw.githubusercontent.com/musabtheone11/roof-measure/roof-cloud-status/latest-qualification.json';
  const WORK_URL='https://raw.githubusercontent.com/musabtheone11/roof-measure/roof-cloud-status/latest-work.json';
  const MONITOR_URL='https://raw.githubusercontent.com/musabtheone11/roof-measure/roof-cloud-status/latest-monitor.json';
  const PIPELINE_URL='https://raw.githubusercontent.com/musabtheone11/roof-measure/roof-cloud-status/latest-pipeline.json';
  const RECOVERY_URL='https://raw.githubusercontent.com/musabtheone11/roof-measure/roof-cloud-status/latest-recovery.json';
  const RECOVERY_MODELS=['free/drex-v2.0','free/gemini-4-hydrogen','free/hy4-flash'];
  const WORKFLOW_URL='https://github.com/musabtheone11/roof-measure/actions/workflows/roof-cloud.yml';
  const POLL_MS=60_000, STALE_MS=36*60*60*1000, HEARTBEAT_MS=5*60*1000;
  const $=id=>document.getElementById(id);
  let snapshot=null, qualification=null, work=null, recovery=null, pipeline=null, monitor=null, inFlight=false, timer=null, lastAttempt=0, lastChecked=null, pipelineWarning='', monitorWarning='', successfulMonitor=null, productionBadge=null;
  const journalErrors={status:null,qualification:null,work:null,recovery:null,pipeline:null,monitor:null};
  const text=(value,max=400)=>typeof value==='string'?value.slice(0,max):'';
  const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
  const usd=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
  const title=value=>text(value,100).replace(/[-_]+/g,' ').replace(/^\w/,letter=>letter.toUpperCase());
  const formatTime=value=>new Date(value).toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  const categories={complete:'complete',completed:'complete',running:'running',in_progress:'running',blocked:'blocked',deferred:'blocked',failed:'failed',disabled:'disabled',rejected:'review','needs-human':'review','review-required':'review',queued:'queued',pending:'queued',scheduled:'queued'};
  const labels={complete:'Recorded complete',completed:'Recorded complete',running:'Running in record',in_progress:'Running in record',blocked:'Blocked',deferred:'Deferred',failed:'Execution failed',disabled:'Disabled',rejected:'Review rejected','needs-human':'Review needed','review-required':'Review needed',queued:'Queued',pending:'Pending',scheduled:'Scheduled'};
  const blockers={CLOUD_SECRET_NOT_CONFIGURED:'The cloud job has no configured APINEX credential.',CHECKPOINT_LINEAGE_BLOCKED:'Previous billing and workflow history could not be verified.',PERMANENT_PROVIDER_FAILURE_REQUIRES_RECONCILIATION:'A provider failure needs reconciliation before more requests.',MODEL_RECONCILIATION_REQUIRED:'A previous request for this model needs reconciliation before another request can run.',PEER_REVIEW_REVISION_REQUIRED:'The contribution was accepted; its peer reviewer requested revisions.',INVALID_AGENT_OUTPUT:'The response did not meet the required output contract.',TIMEOUT:'This request exceeded its runtime limit.',UPSTREAM_HTTP:'The provider returned an HTTP error.',PROVIDER_AUTH_RECONCILIATION_REQUIRED:'Provider authentication needs reconciliation before another request can run.',MODEL_UNAVAILABLE:'The configured model is unavailable.',PRICING_UNKNOWN:'Model pricing has not been verified.',BUDGET_EXCEEDED:'The authorized spending limit was reached.',BUDGET_LIMIT:'This request could not fit within the authorized budget.',CYCLE_REQUEST_LIMIT:'This cycle reached its bounded request limit; the assignment was deferred.',MODEL_NOT_SCHEDULED:'This model was not scheduled in the recorded cycle.'};
  const legacyRoles={critique:{team:'Independent verification',task:'Challenge synthetic evaluation evidence and unsupported conclusions.'},ceo:{team:'Engineering supervision',task:'Review recorded evidence and prioritize proposed improvements.'}};
  const make=(tag,className,value)=>{const element=document.createElement(tag);if(className)element.className=className;if(value!==undefined)element.textContent=value;return element;};
  function checkedStatus(data) {
    if(!data||typeof data!=='object'||Array.isArray(data)||data.schemaVersion!==1||!Array.isArray(data.models)||data.models.length>256)throw new Error('Invalid public status format');
    if(data.repository&&data.repository!=='musabtheone11/roof-measure')throw new Error('Status belongs to another project');
    if(data.models.some(row=>!row||typeof row!=='object'||!text(row.model,180)))throw new Error('Invalid model assignment');
    return data;
  }
  function checkedQualification(data) {
    checkedStatus(data);
    if(!['allowance-qualification','allowance-roster'].includes(data.executionProfile)||data.models.length>51||(data.models.length===0&&data.run?.pipelineResult==='success'))throw new Error('Invalid subscription run scope');
    if(!/^[a-f0-9]{40}$/.test(data.sourceRevision||'')||!Number.isFinite(timestamp(data)))throw new Error('Subscription source or publication time is missing');
    if(count(data.summary?.selectedCount)!==data.models.length||['attemptedCount','validCount','reviewedCount'].some(key=>count(data.summary?.[key])===null||data.summary[key]>data.models.length))throw new Error('Invalid subscription coverage counts');
    return data;
  }
  function checkedWork(data) {
    checkedStatus(data);
    if(data.executionProfile!=='allowance-work'||!/^([a-f0-9]{40})$/.test(data.sourceRevision||'')||!Number.isFinite(timestamp(data)))throw new Error('Invalid work journal provenance');
    const fields=['uniqueModels','workItems','authorTasks','reviewTasks','dispatchedTasks','validatedTasks','independentlyReviewed','awaitingIndependentReview','failed'];
    if(fields.some(key=>count(data.summary?.[key])===null||data.summary[key]>1000000)||data.summary.completedFixes!==0||data.summary.uniqueModels!==data.models.length||new Set(data.models.map(row=>row.model)).size!==data.models.length)throw new Error('Invalid productive work counts');
    if(data.models.some(row=>count(row.taskCount)===null||row.taskCount<1||count(row.validatedTaskCount)===null||row.validatedTaskCount>row.taskCount))throw new Error('Invalid work model counts');
    if(data.models.reduce((sum,row)=>sum+row.taskCount,0)!==data.summary.dispatchedTasks||data.models.reduce((sum,row)=>sum+row.validatedTaskCount,0)!==data.summary.validatedTasks||data.summary.dispatchedTasks>data.summary.authorTasks+data.summary.reviewTasks||data.summary.validatedTasks>data.summary.dispatchedTasks)throw new Error('Inconsistent work task totals');
    return data;
  }
  function checkedRecovery(data) {
    checkedStatus(data);
    if(data.executionProfile!=='allowance-recovery'||!/^([a-f0-9]{40})$/.test(data.sourceRevision||'')||!Number.isFinite(timestamp(data)))throw new Error('Invalid recovery journal provenance');
    if(data.models.length>3||data.models.some(row=>!RECOVERY_MODELS.includes(row.model))||new Set(data.models.map(row=>row.model)).size!==data.models.length||(data.run?.pipelineResult==='success'&&data.models.length!==3))throw new Error('Invalid recovery route selection');
    if(count(data.summary?.selectedCount)!==data.models.length||['attemptedCount','validCount','reviewedCount'].some(key=>count(data.summary?.[key])===null||data.summary[key]>data.models.length))throw new Error('Invalid recovery coverage counts');
    return data;
  }
  function isValid(row) {return row.contributionValidated===true;}
  function reviewState(row) {return typeof row.reviewStatus==='string'?row.reviewStatus:row.reviewStatus?.status;}
  function needsReview(row) {
    if(!isValid(row)&&['failed','blocked','disabled','deferred','pending','queued'].includes(row.status))return false;
    return ['needs-human','review-required','rejected'].includes(row.status)||['needs-human','revise','reject'].includes(row.decision)||
      (isValid(row)&&reviewState(row)!=='complete')||
      (['complete','completed'].includes(row.status)&&['pending','blocked','failed','unavailable'].includes(reviewState(row)));
  }
  function safeProjectURL(value) {
    try {const url=new URL(value);if(url.origin==='https://github.com'&&url.pathname.startsWith('/musabtheone11/roof-measure/')&&!url.username&&!url.password)return url.href;}catch (_) {}
    return null;
  }
  function timestamp(data) {return Date.parse(data.generatedAt||'');}
  function ageLabel(time) {
    if(!Number.isFinite(time))return 'Publication time unavailable';
    const age=Date.now()-time;
    if(age < -5*60*1000)return 'Publication time is ahead of this device';
    if(age<60_000)return 'Published less than a minute ago';
    if(age<60*60*1000)return `Published ${Math.floor(age/60_000)} minutes ago`;
    if(age<48*60*60*1000)return `Published ${Math.floor(age/(60*60*1000))} hours ago`;
    return `Published ${Math.floor(age/(24*60*60*1000))} days ago`;
  }
  function notice(message,kind='') {$('connection').textContent=message;$('connection').dataset.kind=kind;}
  function coverage(data) {
    const counts={complete:0,running:0,blocked:0,failed:0,disabled:0,review:0,queued:0,other:0};
    for(const row of data.models)counts[categories[row.status]||'other']++;
    const unique=new Set(data.models.map(row=>row.model)).size;
    const valid=count(data.fleet?.validCount)??(data.models.some(row=>typeof row.contributionValidated==='boolean')?data.models.filter(isValid).length:null);
    counts.needsReview=data.models.filter(needsReview).length;
    $('coverage').replaceChildren(...[[unique,'Models listed','models'],[valid,'Valid contributions','valid'],[counts.needsReview,'Review needed','review'],[counts.failed,'Execution failed','failed'],[counts.blocked+counts.disabled,'Blocked / deferred / disabled','blocked'],[counts.running,'Running in record','running']].map(([value,label,kind])=>{
      const item=make('div','coverage-item');item.dataset.kind=kind;item.append(make('strong','',value===null?'—':String(value)),make('span','',label));return item;
    }));
    const deferred=data.models.filter(row=>row.status==='deferred').length;
    const extra=[`${counts.complete} with lifecycle “complete”`,deferred?`${deferred} deferred (not running)`:null,counts.queued?`${counts.queued} queued or pending`:null,counts.other?`${counts.other} with unreported status`:null].filter(Boolean);
    const costs=data.models.map(row=>usd(row.reportedUsd)).filter(value=>value!==null);
    $('coverage-note').textContent=`${data.models.length} recorded assignment${data.models.length===1?'':'s'} across ${unique} model${unique===1?'':'s'}; ${extra.join('; ')}. Review-needed assignments can already have valid contributions. ${costs.length?`Reported assignment cost: $${costs.reduce((sum,value)=>sum+value,0).toFixed(4)} (${costs.length}/${data.models.length} cost records).`:'Model costs are not reported in this record.'}`;
    const fleet=data.fleet;
    $('fleet-coverage').hidden=!fleet||fleet.mode!=='all-models';
    if(fleet?.mode==='all-models') {
      const amount=value=>count(value)===null?'Not reported':String(value);
      $('fleet-coverage').textContent=`This full-roster run only. Catalog models: ${amount(fleet.rosterCount)} · Assigned: ${amount(fleet.assignedCount)} · Inference attempted: ${amount(fleet.attemptedCount)} · Valid contributions: ${amount(fleet.validCount)} · Recorded reviews: ${amount(fleet.reviewedCount)}. Accepted output and completed reviews do not establish roofing accuracy or release approval.`;
      const checked=Date.parse(fleet.catalogCheckedAt||'');
      if(Number.isFinite(checked))$('fleet-coverage').append(make('span','secondary',`Model catalog checked ${formatTime(checked)}.`));
    }
    const unavailable=[...new Set((Array.isArray(fleet?.unavailableModels)?fleet.unavailableModels:[])
      .filter(model=>typeof model==='string'&&model.length>0&&model.length<=180))].slice(0,256);
    $('unavailable-models').hidden=unavailable.length===0;
    $('unavailable-count').textContent=`(${unavailable.length})`;
    $('unavailable-list').replaceChildren(...unavailable.map(model=>make('li','',model)));
    return counts;
  }
  function modelRows() {
    return snapshot.models.map(row=>{const legacy=legacyRoles[row.role]||{};return {...row,model:text(row.model,180),team:text(row.team,120)||legacy.team||'Team not recorded',role:text(row.role,120)||'Role not recorded',task:text(row.task,600)||legacy.task||'The published record does not include a task.',reviewerModel:text(row.reviewerModel,180),category:categories[row.status]||'other'};});
  }
  function renderCards() {
    if(!snapshot)return;
    const search=$('search').value.trim().toLocaleLowerCase(),team=$('team').value,status=$('status').value;
    const rows=modelRows().filter(row=>(!team||row.team===team)&&(!status||(status==='valid'?isValid(row):status==='review'?needsReview(row):row.category===status))&&(!search||[row.model,row.team,row.role,row.task,row.reviewerModel,row.code].join(' ').toLocaleLowerCase().includes(search)));
    $('shown').textContent=`Showing ${rows.length} of ${snapshot.models.length} assignments`;
    $('agents').replaceChildren(...rows.map((row,index)=>{
      const card=make('article','agent-card');card.dataset.model=row.model;card.dataset.status=row.category;card.dataset.valid=isValid(row)?'true':row.contributionValidated===false?'false':'unknown';card.setAttribute('aria-labelledby',`model-${index}`);
      const top=make('div','agent-card-top'),states=make('div','card-statuses'),badge=make('span','badge',isValid(row)?'Valid contribution':labels[row.status]||'Not reported');badge.dataset.kind=isValid(row)?'valid':row.category;badge.dataset.state=text(row.status,30);
      states.append(badge);
      if(isValid(row)&&needsReview(row)) {const review=make('span','badge','Review needed');review.dataset.kind='review';states.append(review);}
      else if(isValid(row)&&['failed','blocked','disabled','running'].includes(row.category)) {const state=make('span','badge',labels[row.status]);state.dataset.kind=row.category;states.append(state);}
      top.append(make('span','team-name',row.team),states);
      const heading=make('h3','',row.model);heading.id=`model-${index}`;
      const details=make('dl');
      function detail(label,value,className='') {details.append(make('dt','',label),make('dd',className,value));}
      detail('Role',title(row.role));detail('Assigned task',row.task,'task');detail('Recorded lifecycle',title(row.status)||'Not reported');detail('Independent reviewer',row.reviewerModel||'Not recorded');
      if(row.reviewerModel===row.model)details.lastElementChild.append(make('span','reviewer-note','Same model as author; independence is not established.'));
      if(row.reviewStatus)details.lastElementChild.append(make('span','secondary',`Recorded review status: ${title(typeof row.reviewStatus==='string'?row.reviewStatus:row.reviewStatus.status)||'Not reported'}`));
      if(row.reviewCode)details.lastElementChild.append(make('span','secondary',`Review reason: ${text(row.reviewCode,100)}`));
      card.append(top,heading,details);
      const code=text(row.code,100);
      if(code) {const http=Number.isInteger(row.httpStatus)&&row.httpStatus>=100&&row.httpStatus<=599?` APINEX returned HTTP ${row.httpStatus}.`:'';const block=make('div','blocker',(blockers[code]||`Recorded reason: ${title(code)}.`)+http);block.append(make('code','',code));card.append(block);}
      const result=make('div','card-result');result.append(make('span','',row.decision?`Recommendation: ${title(row.decision)}`:'No recommendation recorded'));
      if(usd(row.reportedUsd)!==null)result.append(make('span','',`Reported $${row.reportedUsd.toFixed(4)}`));
      card.append(result);return card;
    }));
    $('agents').setAttribute('aria-busy','false');$('empty').hidden=rows.length>0;
    $('empty-title').textContent=snapshot.models.length?'No matching assignments':'No model assignments were published';
    $('empty-detail').textContent=snapshot.models.length?'Try a different search or filter.':'The workflow record contains no model rows. Open the cloud execution to check its outcome.';
  }
  function renderSnapshot() {
    const data=snapshot,time=timestamp(data),counts=coverage(data),fresh=Number.isFinite(time)&&Date.now()-time<=STALE_MS&&Date.now()-time>=-5*60*1000;
    const cycleState=title(data.evaluation?.status||'Status not reported');$('cycle-state').textContent=cycleState;$('cycle-state').dataset.kind=data.evaluation?.status==='synthetic-monitoring-pass'?'complete':'review';
    $('published').textContent=Number.isFinite(time)?formatTime(time):'Not reported';
    if(Number.isFinite(time))$('published').dateTime=new Date(time).toISOString();else $('published').removeAttribute('datetime');
    $('age').textContent=ageLabel(time);
    const runURL=safeProjectURL(data.run?.url);$('run-link').href=runURL||WORKFLOW_URL;$('run-link').textContent=runURL?`Run #${text(String(data.run.id),30)}${count(data.run.attempt)?` · attempt ${data.run.attempt}`:''}`:'Open workflow';
    $('run-result').textContent=`Pipeline: ${title(data.run?.pipelineResult||'not reported')}`;
    const started=Date.parse(data.run?.startedAt||'');$('run-started').textContent=Number.isFinite(started)?`Started ${formatTime(started)}`:'';
    if(Number.isFinite(started))$('run-started').dateTime=new Date(started).toISOString();else $('run-started').removeAttribute('datetime');
    const source=/^[a-f0-9]{40}$/.test(data.sourceRevision||'')?data.sourceRevision:null;
    $('source-link').textContent=source?`Source ${source}`:'Source not reported';$('source-link').setAttribute('aria-disabled',source?'false':'true');
    if(source){$('source-link').href=`https://github.com/musabtheone11/roof-measure/commit/${source}`;$('source-link').target='_blank';$('source-link').rel='noopener noreferrer';}else $('source-link').removeAttribute('href');
    const artifactURL=safeProjectURL(data.reportArtifact?.url),available=data.reportArtifact?.available===true&&artifactURL;
    $('evidence-link').textContent=available?'Open report and evidence artifacts':'Evidence not published';$('evidence-link').setAttribute('aria-disabled',available?'false':'true');
    if(available){$('evidence-link').href=artifactURL;$('evidence-link').target='_blank';$('evidence-link').rel='noopener noreferrer';}else $('evidence-link').removeAttribute('href');
    const evaluation=data.evaluation||{};
    $('evaluation').textContent=count(evaluation.attempted)!==null?`${evaluation.diagnosticPasses===null||count(evaluation.diagnosticPasses)===null?'?':evaluation.diagnosticPasses}/${evaluation.attempted} numerical checks passed · ${count(evaluation.generatedCustomerPDFs)===null?'?':evaluation.generatedCustomerPDFs} reports`:'Evaluation counts not reported';
    if(evaluation.evidenceMode==='retained-baseline')$('evaluation').textContent=`Retained baseline: ${count(evaluation.diagnosticPasses)??'?'} / ${count(evaluation.attempted)??'?'} numerical checks passed · ${count(evaluation.retainedCustomerPDFs)??'?'} retained reports · 0 newly generated reports`;
    $('scope').textContent=`${text(data.scope,500)||'Generated synthetic monitoring only; no field accuracy certification or production code promotion.'} This page reads status only and does not start agents.`;
    const legacy=data.models.length>0&&data.models.some(row=>!row.team||!row.task||!row.reviewerModel);
    $('legacy').hidden=!legacy;$('legacy').textContent='This record omits some team, task or reviewer details. Missing metadata is identified below; models absent from this record are not counted.';
    const selected=$('team').value,teams=[...new Set(modelRows().map(row=>row.team))].sort();
    $('team').replaceChildren(new Option('All teams',''),...teams.map(team=>new Option(team,team)));$('team').value=teams.includes(selected)?selected:'';
    renderCards();
    if(!fresh)notice(`Status freshness needs review. ${ageLabel(time)}. Counts and “running” labels describe this older record, not current activity.`,'warning');
    else if(counts.blocked+counts.failed+counts.disabled===data.models.length&&data.models.length)notice(`No model is recorded as running. ${counts.blocked} blocked or deferred; ${counts.failed} execution failures; ${counts.disabled} disabled in this published cycle. Open the cards for the recorded reasons.`,'warning');
    else notice(`Showing the latest published cycle. ${counts.running} assignment${counts.running===1?' is':'s are'} recorded as running; completed results remain visible. This is a status snapshot.`);
  }
  function renderQualification(error=null) {
    $('qualification').hidden=false;
    $('qualification-content').hidden=!qualification;
    if(!qualification) {
      $('qualification-notice').textContent=error?.status===404?'No subscription run journal has been published. The full-roster journal is shown separately.':'Subscription run status could not be loaded. The full-roster journal is shown separately.';
      return;
    }
    const data=qualification,time=timestamp(data),summary=data.summary;
    $('qualification-profile').textContent=data.executionProfile==='allowance-roster'?'Subscription roster':'Targeted qualification';
    $('qualification-notice').textContent=error?'Could not refresh this scoped run. Its last loaded record remains below; full-roster assignments are unchanged.':'This scoped run is separate from the full-roster journal and does not replace its assignments.';
    if(summary.selectedCount===0)$('qualification-notice').textContent+=' No model results published. Inspect this run for its recorded pipeline outcome.';
    $('qualification-notice').dataset.kind=error||summary.selectedCount===0?'warning':'';
    if(!error&&Date.now()-time>STALE_MS)$('qualification-notice').textContent+=' This subscription record is older than 36 hours.';
    const runURL=safeProjectURL(data.run?.url);$('qualification-run').href=runURL||WORKFLOW_URL;$('qualification-run').textContent=`Run #${text(String(data.run?.id||'not reported'),30)} · attempt ${count(data.run?.attempt)??'?'} · pipeline ${title(data.run?.pipelineResult||'not reported')}`;
    $('qualification-time').textContent=formatTime(time);$('qualification-time').dateTime=new Date(time).toISOString();$('qualification-age').textContent=ageLabel(time);
    $('qualification-source').href=`https://github.com/musabtheone11/roof-measure/commit/${data.sourceRevision}`;$('qualification-source').textContent=`Source ${data.sourceRevision}`;
    $('qualification-counts').textContent=`Selected: ${summary.selectedCount} · Inference attempted: ${summary.attemptedCount} · Valid contributions: ${summary.validCount} · Reviews completed: ${summary.reviewedCount}`;
    $('qualification-scope').textContent=text(data.scope,600)||'Scoped subscription run; no full-roster coverage or roof-accuracy approval is implied.';
    $('qualification-models-heading').textContent=`Selected models (${data.models.length})`;
    $('qualification-models').replaceChildren(...data.models.map(row=>{
      const item=make('li');item.append(make('code','',text(row.model,200)),make('span','',`${isValid(row)?'Valid contribution':labels[row.status]||'Not reported'}${needsReview(row)?' · review needed':''} · review ${title(row.reviewStatus||'not reported')}`));
      if(row.code)item.append(make('span','secondary',`Recorded reason: ${text(row.code,100)}`));return item;
    }));
  }
  function renderWork(error=null) {
    $('productive-work').hidden=false;$('work-content').hidden=!work;
    if(!work) {$('work-notice').textContent=error?.status===404?'No productive engineering work journal has been published. The other journals remain separate.':'Productive work status could not be loaded. The other journals remain available.';return;}
    const data=work,time=timestamp(data),summary=data.summary;
    $('work-notice').textContent=error?'Could not refresh this work run. Its last loaded record remains below; roster and subscription records are unchanged.':'These are distinct engineering questions and their task records, separate from model qualification and the full-roster journal.';
    if(summary.workItems===0)$('work-notice').textContent+=' No productive work questions were recorded for this run.';
    else if(summary.dispatchedTasks===0)$('work-notice').textContent+=' Questions were recorded, but no model task was dispatched.';
    if(!error&&Date.now()-time>STALE_MS)$('work-notice').textContent+=' This work record is older than 36 hours.';
    $('work-notice').dataset.kind=error||summary.dispatchedTasks===0?'warning':'';
    $('work-run').href=safeProjectURL(data.run?.url)||WORKFLOW_URL;$('work-run').textContent=`Run #${text(String(data.run?.id||'not reported'),30)} · attempt ${count(data.run?.attempt)??'?'} · pipeline ${title(data.run?.pipelineResult||'not reported')}`;
    $('work-time').textContent=formatTime(time);$('work-time').dateTime=new Date(time).toISOString();$('work-age').textContent=ageLabel(time);
    $('work-source').href=`https://github.com/musabtheone11/roof-measure/commit/${data.sourceRevision}`;$('work-source').textContent=`Source ${data.sourceRevision}`;
    $('work-counts').replaceChildren(...[['workItems','Distinct work questions'],['uniqueModels','Unique models used'],['dispatchedTasks','Tasks dispatched'],['validatedTasks','Validated task outputs'],['independentlyReviewed','Independently reviewed'],['completedFixes','Completed fixes']].map(([key,label])=>{
      const cell=make('div');cell.dataset.metric=key;cell.append(make('dt','',label),make('dd','',String(summary[key])));return cell;
    }));
    $('work-task-counts').textContent=`Author tasks: ${summary.authorTasks} · Review tasks: ${summary.reviewTasks} · Awaiting independent review: ${summary.awaitingIndependentReview} · Failed tasks: ${summary.failed}`;
    $('work-scope').textContent=text(data.scope,600)||'Scoped engineering work; accepted proposals are subject to independent verification and implementation before release.';
    const artifact=safeProjectURL(data.reportArtifact?.url),available=data.reportArtifact?.available===true&&artifact;
    $('work-evidence').textContent=available?'Open work and review evidence artifacts':'Work evidence not published';$('work-evidence').setAttribute('aria-disabled',available?'false':'true');
    if(available){$('work-evidence').href=artifact;$('work-evidence').target='_blank';$('work-evidence').rel='noopener noreferrer';}else $('work-evidence').removeAttribute('href');
    $('work-models-heading').textContent=`Model task counts (${data.models.length} unique models)`;
    $('work-models').replaceChildren(...data.models.map(row=>{const item=make('li');item.append(make('code','',text(row.model,200)),make('span','',`${row.taskCount} recorded tasks · ${row.validatedTaskCount} validated outputs`));return item;}));
  }
  function renderRecovery(error=null) {
    $('qualification').hidden=false;$('recovery').hidden=false;$('recovery-content').hidden=!recovery;
    if(!recovery){$('recovery-notice').textContent=error?.status===404?'No targeted recovery journal has been published. The subscription, full-roster and work journals are unchanged.':'Recovery status could not be loaded. The other journals remain available.';return;}
    const data=recovery,time=timestamp(data),summary=data.summary;
    $('recovery-notice').textContent=error?'Could not refresh this recovery run. Its last loaded record remains below; the other journals are unchanged.':'A separate check of three selected routes. It does not replace the broader subscription run, full-roster journal or productive work records.';
    if(summary.selectedCount===0)$('recovery-notice').textContent+=' No recovery model results were published for this run.';
    if(!error&&Date.now()-time>STALE_MS)$('recovery-notice').textContent+=' This recovery record is older than 36 hours.';
    $('recovery-notice').dataset.kind=error||summary.selectedCount===0?'warning':'';
    $('recovery-run').href=safeProjectURL(data.run?.url)||WORKFLOW_URL;$('recovery-run').textContent=`Run #${text(String(data.run?.id||'not reported'),30)} · attempt ${count(data.run?.attempt)??'?'} · pipeline ${title(data.run?.pipelineResult||'not reported')}`;
    $('recovery-time').textContent=formatTime(time);$('recovery-time').dateTime=new Date(time).toISOString();$('recovery-age').textContent=ageLabel(time);
    $('recovery-source').href=`https://github.com/musabtheone11/roof-measure/commit/${data.sourceRevision}`;$('recovery-source').textContent=`Source ${data.sourceRevision}`;
    $('recovery-counts').textContent=`Published route records: ${summary.selectedCount} / 3 · Inference attempted: ${summary.attemptedCount} · Valid contributions: ${summary.validCount} · Reviews completed: ${summary.reviewedCount}`;
    $('recovery-scope').textContent=text(data.scope,600)||'Three selected recovery routes only; no whole-catalog, implemented-fix or roofing-accuracy approval is implied.';
    $('recovery-models-heading').textContent=`Recovery route records (${data.models.length} of 3 targets)`;
    $('recovery-models').replaceChildren(...data.models.map(row=>{const item=make('li');item.append(make('code','',text(row.model,200)),make('span','',`${isValid(row)?'Valid contribution':labels[row.status]||'Not reported'}${needsReview(row)?' · review needed':''} · review ${title(row.reviewStatus||'not reported')}`));if(row.code)item.append(make('span','secondary',`Recorded reason: ${text(row.code,100)}`));return item;}));
    const artifact=safeProjectURL(data.reportArtifact?.url),available=data.reportArtifact?.available===true&&artifact;$('recovery-evidence').textContent=available?'Open targeted recovery evidence':'Recovery evidence not published';$('recovery-evidence').setAttribute('aria-disabled',available?'false':'true');
    if(available){$('recovery-evidence').href=artifact;$('recovery-evidence').target='_blank';$('recovery-evidence').rel='noopener noreferrer';}else $('recovery-evidence').removeAttribute('href');
  }
  const STATIONS=[['generate','Generate reports','reports'],['compare','Compare measurements','checks'],['review','Independent review','reviews'],['propose','Propose fixes','proposals'],['verify','Verify','candidates'],['release','Release','releases']];
  const PIPELINE_STATES=new Set(['waiting','pending','queued','running','in_progress','complete','completed','failed','blocked','paused','unknown','cancelled','skipped']);
  const stageState=value=>({in_progress:'running',completed:'complete',pending:'waiting',queued:'waiting',cancelled:'failed',paused:'waiting'}[value]||value);
  function checkedPipeline(data) {
    if(!data||data.schemaVersion!==1||data.repository!=='musabtheone11/roof-measure'||!['roof-cloud.yml','roof-monitor.yml'].includes(data.workflow)||!/^[a-f0-9]{40}$/.test(data.sourceRevision||'')||!Number.isFinite(timestamp(data)))throw new Error('Invalid pipeline provenance');
    const run=data.run,id=String(run?.id||'');
    if(!/^\d{1,30}$/.test(id)||count(run?.attempt)===null||run.attempt<1||run.attempt>1000000||!Number.isFinite(Date.parse(run.startedAt||''))||run.url!==`https://github.com/musabtheone11/roof-measure/actions/runs/${id}`)throw new Error('Invalid pipeline execution');
    if((data.final!==undefined&&typeof data.final!=='boolean')||!PIPELINE_STATES.has(data.status)||count(data.heartbeatSequence)===null||data.heartbeatSequence>1000000||!Array.isArray(data.stages)||data.stages.length!==6)throw new Error('Invalid pipeline status');
    if(data.final===true&&!['complete','completed','failed','cancelled','skipped','paused','blocked'].includes(data.status))throw new Error('A final pipeline must be terminal');
    const ids=new Set();
    for(const stage of data.stages) {
      const definition=STATIONS.find(([id])=>id===stage?.id);
      if(!definition||ids.has(stage.id)||!PIPELINE_STATES.has(stage.status)||stage.unit!==definition[2]||!Number.isFinite(Date.parse(stage.updatedAt||'')))throw new Error('Invalid pipeline station');
      ids.add(stage.id);
      if(['completed','total'].some(key=>stage[key]!==null&&(count(stage[key])===null||stage[key]>1000000))||(stage.completed!==null&&stage.total!==null&&stage.completed>stage.total))throw new Error('Invalid pipeline station counts');
      if(stage.code!==undefined&&stage.code!==null&&!/^[A-Z0-9_]{1,100}$/.test(stage.code))throw new Error('Invalid pipeline station reason');
    }
    checkedRunArtifact(data);
    return data;
  }
  function progressRejection(previous,next,sequence=false) {
    if(!previous)return '';
    const sameRun=String(previous.run.id)===String(next.run.id),before=Date.parse(previous.run.startedAt),after=Date.parse(next.run.startedAt);
    if(!sameRun)return after>before?'':'An older or chronologically ambiguous execution was ignored; the last accepted record is retained.';
    if(previous.workflow!==next.workflow||previous.sourceRevision!==next.sourceRevision)return 'A record with changed execution provenance was ignored; the last accepted record is retained.';
    if(next.run.attempt<previous.run.attempt)return 'An older execution attempt was ignored; the last accepted record is retained.';
    if(next.run.attempt>previous.run.attempt)return after>=before?'':'An older execution attempt was ignored; the last accepted record is retained.';
    if(after!==before)return 'A record with changed execution start time was ignored; the last accepted record is retained.';
    if(timestamp(next)<timestamp(previous)||(sequence&&next.heartbeatSequence<previous.heartbeatSequence))return 'An older heartbeat was ignored; the last accepted record is retained.';
    if(sequence) {
      const terminal=status=>['complete','completed','failed','cancelled','skipped','paused','blocked'].includes(status);
      if((previous.final===true&&next.final!==true)||(terminal(previous.status)&&!terminal(next.status)))return 'A completed execution cannot return to active work; the last accepted record is retained.';
      // A terminal Actions observation may precede the final artifact. Its
      // explicit final publication can enrich counts at the same tick.
      const finalPromotion=previous.final!==true&&next.final===true;
      if(next.heartbeatSequence===previous.heartbeatSequence&&!finalPromotion&&JSON.stringify(next)!==JSON.stringify(previous))return 'A changed record reused a heartbeat; the last accepted record is retained.';
    }
    return '';
  }
  function checkedRunArtifact(data) {
    const artifact=data.reportArtifact;
    if(!artifact)return;
    const runURL=data.run.url,url=artifact.url;
    const bound=typeof url==='string'&&(url===runURL+'#artifacts'||new RegExp('^'+runURL.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'/artifacts/\\d+$').test(url));
    if(typeof artifact.available!=='boolean'||(url!==null&&url!==undefined&&(!safeProjectURL(url)||!bound))||(artifact.available&&!bound))throw new Error('Invalid run artifact binding');
  }
  function checkedMonitor(data) {
    if(!data||data.schemaVersion!==1||data.repository!=='musabtheone11/roof-measure'||!['roof-cloud.yml','roof-monitor.yml'].includes(data.workflow)||data.executionProfile!=='deterministic-monitoring'||!/^[a-f0-9]{40}$/.test(data.sourceRevision||'')||!Number.isFinite(timestamp(data)))throw new Error('Invalid monitor provenance');
    const run=data.run,id=String(run?.id||'');
    if(!/^\d{1,30}$/.test(id)||count(run?.attempt)===null||run.attempt<1||run.attempt>1000000||!Number.isFinite(Date.parse(run.startedAt||''))||run.url!==`https://github.com/musabtheone11/roof-measure/actions/runs/${id}`)throw new Error('Invalid monitor execution');
    if(data.modelRequests!==0||data.productionReleaseApproved!==false||data.fieldAccuracyValidated!==false||data.evaluation?.productionReleaseApproved!==false||data.evaluation?.fieldAccuracyValidated!==false)throw new Error('Monitor scope is not zero-inference synthetic monitoring');
    const evaluation=data.evaluation,fields=['attempted','diagnosticPasses','traceFailures','generatedCustomerPDFs','pdfChecked','pdfFailed'];
    const bounds=[['diagnosticPasses','attempted'],['traceFailures','attempted'],['generatedCustomerPDFs','attempted'],['pdfChecked','attempted'],['pdfFailed','pdfChecked']];
    // A missing PDF can still have a failed verification attempt, so checked
    // count is bounded by attempted cases, not by successfully generated PDFs.
    if(fields.some(key=>evaluation[key]!==null&&(count(evaluation[key])===null||evaluation[key]>1000000))||bounds.some(([value,total])=>evaluation[value]!==null&&evaluation[total]!==null&&evaluation[value]>evaluation[total]))throw new Error('Invalid monitor evaluation counts');
    checkedRunArtifact(data);return data;
  }
  function reportEvidence() {
    return [monitor,snapshot].filter(Boolean).sort((a,b)=>timestamp(b)-timestamp(a))[0]||null;
  }
  function sourceAge(data) {
    const time=timestamp(data);
    return !Number.isFinite(time)?'Publication time unavailable':ageLabel(time);
  }
  function evidenceKind(data,kind) {
    if(/synthetic/i.test(text(data?.scope,1000)))return 'Synthetic evidence';
    if(kind==='work')return 'Engineering outputs · not field verified';
    if(['qualification','recovery'].includes(kind))return 'Model qualification';
    return 'Evidence type unverified';
  }
  function wireEvidence(link,url,label) {
    const safe=safeProjectURL(url);link.textContent=label;link.setAttribute('aria-disabled',safe?'false':'true');
    if(safe){link.href=safe;link.target='_blank';link.rel='noopener noreferrer';}else link.removeAttribute('href');
  }
  function provenance(data,className='station-provenance') {
    const out=make('div',className);
    if(!data){out.append(make('span','secondary','No source published'));return out;}
    const run=make('a','station-run');wireEvidence(run,data.run?.url,`Run #${text(String(data.run?.id||'not reported'),30)}`);out.append(run);
    const time=timestamp(data),date=make('time','secondary',Number.isFinite(time)?`${formatTime(time)} · ${sourceAge(data)}`:'Publication time unavailable');
    if(Number.isFinite(time))date.dateTime=new Date(time).toISOString();out.append(date);
    const revision=/^[a-f0-9]{40}$/.test(data.sourceRevision||'')?data.sourceRevision:null;
    if(revision){const source=make('a','station-source',`Source ${revision.slice(0,10)}`);source.href=`https://github.com/musabtheone11/roof-measure/commit/${revision}`;source.title=revision;source.setAttribute('aria-label',`Source ${revision}`);source.target='_blank';source.rel='noopener noreferrer';out.append(source);}
    if(data.reportArtifact?.available===true){const evidence=make('a','station-evidence');wireEvidence(evidence,data.reportArtifact.url,'Evidence ↗');out.append(evidence);}
    return out;
  }
  function comparisonCounts(evaluation) {
    const attempted=count(evaluation?.attempted),passed=count(evaluation?.diagnosticPasses);
    return attempted!==null&&attempted<=1000000&&passed!==null&&passed<=attempted?{attempted,passed,needsReview:attempted-passed}:null;
  }
  function comparisonSummary(evaluation,result) {
    let summary=`${evaluation.evidenceMode==='retained-baseline'?'Retained baseline. ':''}${result.attempted} cases processed. ${result.needsReview} of ${result.attempted} cases need review.`;
    const checked=count(evaluation.pdfChecked),failed=count(evaluation.pdfFailed);
    if(checked===null||failed===null||failed>checked||checked>result.attempted)return summary+' PDF results are not published.';
    if(checked===result.attempted&&checked>0&&failed===0)return summary+` All ${checked} PDFs passed.`;
    return summary+` ${checked} of ${result.attempted} PDFs checked. ${failed} PDF checks failed.`;
  }
  function matchingMonitor() {
    return monitor&&monitor.run.id===pipeline.run.id&&monitor.run.attempt===pipeline.run.attempt&&monitor.sourceRevision===pipeline.sourceRevision&&monitor.workflow===pipeline.workflow?monitor:null;
  }
  function recordedStations() {
    const report=reportEvidence(),reportKind=report===monitor?'monitor':'status',evaluation=report?.evaluation||{},summary=work?.summary;
    const rows=STATIONS.map(([id,label,unit])=>({id,label,unit,state:'unknown',stateLabel:'No evidence',metric:'—',detail:'No station evidence has been published.',data:null,kind:null,completed:null,total:null}));
    function set(id,fields){Object.assign(rows.find(row=>row.id===id),fields);}
    const generated=count(evaluation.generatedCustomerPDFs),retained=count(evaluation.retainedCustomerPDFs),attempted=count(evaluation.attempted),passed=count(evaluation.diagnosticPasses);
    if(report) {
      const isRetained=evaluation.evidenceMode==='retained-baseline',reportFailed=['failure','failed','cancelled'].includes(report.run?.pipelineResult)||evaluation.status==='cycle-unavailable';
      set('generate',{data:report,kind:reportKind,state:reportFailed?'failed':isRetained?'waiting':generated===null?'unknown':generated>0?'complete':'waiting',stateLabel:reportFailed?'Report job failed':isRetained?'Retained baseline':'Recorded result',metric:isRetained?String(retained??'—'):String(generated??'—'),unit:isRetained?'retained PDFs':'generated PDFs',detail:isRetained?'Saved baseline artifacts; no newly generated PDFs in this run.':`${count(evaluation.pdfChecked)??'Unknown'} PDFs checked; ${count(evaluation.pdfFailed)??'unknown'} PDF failures.`,completed:null,total:null});
      set('compare',{data:report,kind:reportKind,state:attempted===null||passed===null?(reportFailed?'failed':'unknown'):attempted===0?'waiting':passed===attempted?'complete':'blocked',stateLabel:reportFailed?'Report job failed':attempted>0&&passed!==null&&passed<attempted?'Needs correction':'Recorded checks',metric:attempted===null||passed===null?'—':`${passed} / ${attempted}`,unit:'numerical checks passed',detail:comparisonCounts(evaluation)?comparisonSummary(evaluation,comparisonCounts(evaluation)):'Pass and review counts are not published.',completed:passed,total:attempted});
      const approval=evaluation.productionReleaseApproved;
      set('release',{data:report,kind:reportKind,state:approval===false?'blocked':'waiting',stateLabel:approval===false?'Candidate held':'Release unverified',metric:approval===true?'Candidate approval':'No candidate release',unit:'engineering changes',detail:approval===true?'An approval flag is recorded; no deployed candidate event is published. These gates apply to proposed product changes.':'No candidate release evidence is published in this run. These gates apply to engineering changes proposed by the workflow.'});
    }
    if(work&&summary) {
      set('review',{data:work,kind:'work',state:summary.failed>0?'failed':summary.awaitingIndependentReview>0?'waiting':summary.independentlyReviewed>0?'complete':'waiting',stateLabel:summary.awaitingIndependentReview>0?'Awaiting review':'Recorded reviews',metric:`${summary.independentlyReviewed} / ${summary.workItems}`,unit:'questions reviewed',detail:`${summary.awaitingIndependentReview} awaiting independent review; ${summary.failed} failed tasks. Review is not implementation approval.`,completed:summary.independentlyReviewed,total:summary.workItems});
      set('propose',{data:work,kind:'work',state:'waiting',stateLabel:'Proposal evidence',metric:String(summary.workItems),unit:'engineering questions',detail:`${summary.authorTasks} author task records; ${summary.validatedTasks} validated author/review outputs. These are not implemented fixes.`});
      set('verify',{data:work,kind:'work',state:'waiting',stateLabel:'Awaiting candidate',metric:String(summary.completedFixes),unit:'completed fixes',detail:'Validated task outputs and peer reviews do not establish that a product change was implemented and verified.'});
    }
    for(const row of rows) {
      if(!row.data)continue;
      const time=timestamp(row.data),age=Date.now()-time;
      if(journalErrors[row.kind]){row.state='unknown';row.stateLabel='Refresh failed';row.detail+=' Showing the last loaded record; current activity is unverified.';}
      else if(!Number.isFinite(time)||age<0||age>STALE_MS){row.state='stale';row.stateLabel='Older / unverified';}
    }
    return rows;
  }
  function pipelineStations() {
    const age=Date.now()-timestamp(pipeline),fresh=age>=0&&age<=HEARTBEAT_MS&&!journalErrors.pipeline;
    return STATIONS.map(([id,label,unit])=>{
      const stage=pipeline.stages.find(row=>row.id===id);let state=stageState(stage.status),stateLabel=title(stage.status),metric=stage.completed===null?'—':String(stage.completed),detail='Counts are recorded facts for this station, not a forecast.';
      if(stage.total!==null)metric+=` / ${stage.total}`;
      const stageAge=Date.now()-Date.parse(stage.updatedAt);
      if(state==='running'&&(!fresh||!['running','in_progress'].includes(pipeline.status)||stageAge<0||stageAge>HEARTBEAT_MS)){state='stale';stateLabel='Activity unverified';detail='The last heartbeat cannot establish that this station is still running.';}
      else if(state==='running')stateLabel='Running in heartbeat';
      if(stage.code==='STEP_GROUPED'){state=fresh?'unknown':'stale';stateLabel=fresh?'Grouped execution':'Activity unverified';detail='A shared cycle step is observed. Exact station progress and counts are not published.';}
      if(stage.code==='NO_AUTOMATIC_CODE_CHANGE'){state='skipped';stateLabel='Not automated';metric='—';detail='This run does not implement product code changes or release them. A separate candidate and its required checks are needed.';}
      if(stage.code==='DETERMINISTIC_MONITOR_NO_INFERENCE'){state='skipped';stateLabel='Not scheduled';detail='This report-monitoring run does not request independent model review.';}
      // This observer publishes Actions steps, not deployment attestations. A
      // successful step or approval flag must never turn into a release claim.
      if(id==='release'){state=stage.code==='NO_AUTOMATIC_CODE_CHANGE'?'skipped':'waiting';stateLabel=stage.code==='NO_AUTOMATIC_CODE_CHANGE'?'Not automated':'Release unverified';metric='No candidate release';detail='No verified candidate release event is published in this run. Proposed product changes are not automatically promoted; their checks and approvals remain separate.';}
      let displayUnit=id==='compare'?'checks processed':unit,completed=stage.completed,total=stage.total;
      if(id==='compare'&&pipeline.final===true&&['complete','completed','failed','blocked'].includes(stage.status)&&stage.code!=='STEP_GROUPED') {
        const report=matchingMonitor(),inline=pipeline.evaluation,evaluation=inline??report?.evaluation,result=comparisonCounts(evaluation);
        if(result) {
          metric=`${result.passed} / ${result.attempted}`;displayUnit=evaluation.evidenceMode==='retained-baseline'?'retained numerical checks passed':'numerical checks passed';completed=result.passed;total=result.attempted;
          detail=comparisonSummary(evaluation,result);
          const pdfFailure=count(evaluation.pdfFailed)>0&&count(evaluation.pdfChecked)!==null&&evaluation.pdfFailed<=evaluation.pdfChecked&&evaluation.pdfChecked<=result.attempted;
          stateLabel=result.needsReview?'Needs review':pdfFailure?'PDF checks failed':state==='complete'?'Numerical checks passed':'Review required';
          if(!inline&&journalErrors.monitor){state='unknown';stateLabel='Evaluation refresh failed';detail+=' The last same-run evaluation is retained.';}
        } else detail='Processed check counts are shown. Final pass and review counts are not published for this execution.';
      }
      if(journalErrors.pipeline){state='unknown';stateLabel='Refresh failed';detail+=' The last loaded record is retained; current activity is unverified.';}
      return{id,label,unit:id==='release'?'engineering changes':stage.code==='STEP_GROUPED'?'count not published':displayUnit,state,stateLabel,metric,detail,data:pipeline,kind:'pipeline',completed:id==='release'||stage.code==='STEP_GROUPED'?null:completed,total:id==='release'||stage.code==='STEP_GROUPED'?null:total,code:stage.code};
    });
  }
  function renderPlantStations(rows) {
    $('plant-stations').replaceChildren(...rows.map((row,index)=>{
      const station=make('li','station');station.dataset.stage=row.id;station.dataset.state=row.state;station.dataset.runId=String(row.data?.run?.id||'');
      const head=make('div','station-head'),state=make('span','station-state',row.stateLabel);state.dataset.state=row.state;head.append(make('span','station-number',String(index+1).padStart(2,'0')),state);
      const metric=make('p','station-metric',row.metric);metric.append(make('span','station-unit',row.unit));
      station.append(head,make('h3','',row.label),metric,make('p','station-detail',row.detail));
      if(row.completed!==null&&row.total!==null&&row.total>0&&row.completed<=row.total){const meter=make('div','station-meter'),fill=make('div','station-meter-fill');fill.style.width=`${row.completed/row.total*100}%`;meter.setAttribute('aria-label',`${row.completed} of ${row.total} ${row.unit}`);meter.append(fill);station.append(meter);}
      if(row.data)station.append(make('span','station-kind',evidenceKind(row.data,row.kind)));
      if(row.code)station.append(make('code','station-code',row.code));
      station.append(provenance(row.data));
      return station;
    }));
  }
  function renderPlantJobs() {
    const records=[['monitor','Scheduled report monitor',monitor],['status','Report reference batch',snapshot],['qualification','Subscription qualification',qualification],['recovery','Targeted route recovery',recovery],['work','Engineering questions',work]].filter(([, ,data])=>data).sort((a,b)=>timestamp(b[2])-timestamp(a[2]));
    if(!records.length){$('plant-jobs').replaceChildren(make('li','plant-job','No finished job evidence has been loaded.'));return;}
    $('plant-jobs').replaceChildren(...records.map(([kind,label,data])=>{
      const item=make('li','plant-job');item.dataset.journal=kind;item.dataset.runId=String(data.run?.id||'');
      const top=make('div','job-top'),badge=make('span','badge',journalErrors[kind]?'Refresh failed':`Recorded ${title(data.run?.pipelineResult||'outcome unreported')}`);badge.dataset.kind=journalErrors[kind]?'review':data.run?.pipelineResult==='success'?'complete':'failed';top.append(make('h3','',label),badge);
      let detail='Counts not reported.';
      if(kind==='status'||kind==='monitor'){const e=data.evaluation||{};detail=e.evidenceMode==='retained-baseline'?`${count(e.retainedCustomerPDFs)??'Unknown'} retained PDFs; 0 newly generated. ${count(e.diagnosticPasses)??'?'} / ${count(e.attempted)??'?'} numerical checks passed.`:`${count(e.generatedCustomerPDFs)??'Unknown'} generated PDFs; ${count(e.diagnosticPasses)??'?'} / ${count(e.attempted)??'?'} numerical checks passed.`;}
      else if(kind==='work'){const s=data.summary;detail=`${s.workItems} questions · ${s.validatedTasks} validated task outputs · ${s.independentlyReviewed} independently reviewed · ${s.completedFixes} completed fixes.`;}
      else{const s=data.summary;detail=`${s.attemptedCount} attempted · ${s.validCount} valid contributions · ${s.reviewedCount} reviews completed.`;}
      item.append(top,make('p','job-detail',detail),make('span','station-kind',evidenceKind(data,kind)),provenance(data,'job-links'));
      if(journalErrors[kind])item.append(make('p','secondary','Last loaded evidence retained. This journal could not refresh.'));
      return item;
    }));
  }
  function usableMonitor(data) {
    if(!data||data.run.pipelineResult!=='success'||data.evaluation.evidenceMode==='retained-baseline')return false;
    const evaluation=data.evaluation,generated=count(evaluation.generatedCustomerPDFs),checked=count(evaluation.pdfChecked),time=timestamp(data);
    return generated>0&&checked!==null&&checked>=generated&&evaluation.pdfFailed===0&&time>=Date.parse(data.run.startedAt)&&time<=Date.now();
  }
  function renderProductionStatus() {
    if(usableMonitor(monitor)&&(!successfulMonitor||timestamp(monitor)>=timestamp(successfulMonitor)))successfulMonitor=monitor;
    const evaluation=monitor?.evaluation,result=comparisonCounts(evaluation),generated=count(evaluation?.generatedCustomerPDFs),retained=evaluation?.evidenceMode==='retained-baseline';
    $('production-generated').textContent=generated===null?'—':String(generated);
    $('production-passes').textContent=result?`${result.passed} of ${result.attempted}`:'Not published';
    $('production-review').textContent=result?String(result.needsReview):'Not published';
    const completed=$('production-completed');
    if(successfulMonitor){completed.textContent=formatTime(timestamp(successfulMonitor));completed.dateTime=new Date(timestamp(successfulMonitor)).toISOString();}
    else {completed.textContent='Not published';completed.removeAttribute('datetime');}
    const outcome=monitor?.run.pipelineResult,monitorAge=monitor?Date.now()-timestamp(monitor):null,pipelineAge=pipeline?Date.now()-timestamp(pipeline):null;
    const batchUnverified=Boolean(journalErrors.monitor||monitorWarning||monitorAge!==null&&monitorAge<0||monitor&&!['success','failure','failed','cancelled'].includes(outcome));
    const runUnverified=Boolean(journalErrors.pipeline&&journalErrors.pipeline.status!==404||pipelineWarning||pipelineAge!==null&&pipelineAge<0);
    const active=Boolean(pipeline&&pipeline.workflow==='roof-monitor.yml'&&pipeline.final!==true&&['running','in_progress'].includes(pipeline.status)&&pipelineAge>=0&&pipelineAge<=HEARTBEAT_MS&&!runUnverified);
    const age=successfulMonitor?Date.now()-timestamp(successfulMonitor):null,minutes=age===null?null:Math.floor(age/60000);
    const failed=['failure','failed','cancelled'].includes(outcome),overdue=age!==null&&age>35*60000&&!active&&!batchUnverified&&!runUnverified;
    let state='unknown',label='Awaiting batch',kind='queued',message='No successful numeric batch has been loaded. Timing is unknown.';
    if(batchUnverified){label='Batch status unverified';kind='review';message='Could not confirm the latest batch. Saved results remain visible. Timing is unverified.';}
    else if(runUnverified){label='Run status unverified';kind='review';message='Current numeric run status is unverified. Saved batch results remain visible.';}
    else if(active){state='active';label='Numeric run observed';kind='running';message='A numeric batch was active in its latest heartbeat.';}
    else if(overdue){state='overdue';label='Next batch overdue';kind='review';message=`Next batch overdue. The last successful batch was published ${minutes} minutes ago. No fresh numeric run is recorded.`;}
    else if(age!==null){state='recent';label='Batch recorded';kind='complete';message=`The last successful batch was published ${minutes===0?'less than a minute':minutes+' minutes'} ago.`;}
    if(failed&&!batchUnverified){label='Latest batch failed';kind='failed';message+=' The latest batch failed. Check its run evidence.';}
    else if(retained&&!batchUnverified){label='Retained baseline';kind='review';message+=' The latest record is a retained baseline.';}
    $('production-cadence').dataset.state=state;$('production-cadence').textContent=message;
    $('production-state').textContent=label;$('production-state').dataset.kind=kind;
    // the company map shows this same verdict, so the two can never disagree about the test batch
    productionBadge={state,kind,label,at:successfulMonitor?timestamp(successfulMonitor):null};
  }
  function renderPlant() {
    renderProductionStatus();
    const hasPipeline=Boolean(pipeline),error=journalErrors.pipeline;
    if(lastChecked){$('plant-last-checked').dateTime=new Date(lastChecked).toISOString();$('plant-last-checked').textContent=formatTime(lastChecked);}
    const failed=Object.values(journalErrors).filter(error=>error&&error.status!==404).length,missing=Object.values(journalErrors).filter(error=>error?.status===404).length;
    $('plant-freshness').textContent=`Refreshes every 60 seconds while visible. ${failed||missing?`${failed} failed reads; ${missing} of 6 journals not yet published. Retained evidence is identified.`:'All 6 journal reads succeeded.'}`;
    if(!lastChecked)$('plant-freshness').textContent='Checking six public journals; refreshes every 60 seconds while visible.';
    if(pipelineWarning||monitorWarning)$('plant-freshness').textContent+=' '+[pipelineWarning,monitorWarning].filter(Boolean).join(' ');
    if(hasPipeline) {
      const time=timestamp(pipeline),age=Date.now()-time,fresh=age>=0&&age<=HEARTBEAT_MS&&!error,active=['running','in_progress'].includes(pipeline.status);
      $('plant-mode').textContent=error?'Last loaded pipeline':active&&fresh?'Observed run':'Recorded pipeline';$('plant-mode').dataset.kind=error?'review':active?(fresh?'running':'review'):stageState(pipeline.status);
      $('plant-status').textContent=error?'Live progress could not refresh. The last loaded pipeline is retained; current activity is unverified.':active&&!fresh?'The pipeline heartbeat is old or ahead of this device. Current activity is unverified.':active?`Run #${pipeline.run.id} was active in its latest heartbeat. Grouped steps do not identify an exact station.`:`Run #${pipeline.run.id}: ${title(pipeline.status)} in the last published record. This is a recorded result, not a claim that work is running now.`;
      $('plant-status').dataset.state=error||active&&!fresh?'stale':stageState(pipeline.status);
      wireEvidence($('plant-run'),pipeline.run.url,`Run #${pipeline.run.id} · attempt ${pipeline.run.attempt}`);
      wireEvidence($('plant-source'),`https://github.com/musabtheone11/roof-measure/commit/${pipeline.sourceRevision}`,pipeline.sourceRevision.slice(0,12));$('plant-source').title=pipeline.sourceRevision;
      $('plant-heartbeat').textContent=`Tick ${pipeline.heartbeatSequence} · ${sourceAge(pipeline)}`;
      $('plant-source-note').textContent=`${evidenceKind(pipeline,'pipeline')}. Stations below follow this one observed run. Completed cohort records remain separate underneath.`;
      wireEvidence($('plant-evidence'),pipeline.reportArtifact?.available?pipeline.reportArtifact.url:null,pipeline.reportArtifact?.available?'Open run evidence ↗':'Run evidence not yet published');
      renderPlantStations(pipelineStations());
    } else {
      $('plant-mode').textContent='Recorded station evidence';$('plant-mode').dataset.kind='queued';
      $('plant-status').textContent=lastChecked?(error?.status===404?'No live pipeline journal is published. Each station shows its own latest recorded evidence; current activity is unverified.':'Live pipeline status is unavailable. Each station retains its separate recorded evidence; current activity is unverified.'):'Checking the published workflow and station evidence…';$('plant-status').dataset.state=lastChecked?'unknown':'waiting';
      $('plant-heartbeat').textContent='No live progress ticks published';
      $('plant-source-note').textContent='These station counts come from different runs, not one shared batch. Synthetic report checks, engineering outputs and field-verified work must not be treated as equivalent.';
      renderPlantStations(recordedStations());
    }
    $('report-plant').dataset.mode=hasPipeline?'pipeline':'recorded';
    renderPlantJobs();
  }

  function schedule() {
    clearTimeout(timer);if(document.visibilityState!=='visible')return;
    timer=setTimeout(refresh,Math.max(0,POLL_MS-(Date.now()-lastAttempt)));
  }
  async function refresh() {
    if(inFlight)return;
    if(document.visibilityState!=='visible'){schedule();return;}
    inFlight=true;lastAttempt=Date.now();$('refresh').disabled=true;$('refresh').textContent='Refreshing…';renderPlant();
    async function read(url,validate) {
      const response=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(15_000)});
      if(!response.ok){const error=new Error(`HTTP ${response.status}`);error.status=response.status;throw error;}
      const body=await response.text();if(body.length>262144)throw new Error('Status exceeds its size limit');return validate(JSON.parse(body));
    }
    try {
      await Promise.allSettled([
        read(STATUS_URL,checkedStatus).then(data=>{journalErrors.status=null;snapshot=data;renderSnapshot();}).catch(error=>{
          journalErrors.status=error;
          if(snapshot)renderSnapshot();else {$('agents').setAttribute('aria-busy','false');$('empty').hidden=false;$('empty-title').textContent='Agent status is unavailable';$('empty-detail').textContent='Refresh to try again, or open the cloud workflow to inspect its latest run.';}
          notice(`Could not refresh public status${/^HTTP \d{3}$/.test(error.message)?` (${error.message})`:''}. ${snapshot?'The last successfully loaded record remains below; current activity is unverified.':'No model activity has been loaded. Open the cloud workflow or try Refresh status.'}`,'error');
        }),
        read(QUALIFICATION_URL,checkedQualification).then(data=>{journalErrors.qualification=null;qualification=data;renderQualification();}).catch(error=>{journalErrors.qualification=error;renderQualification(error);}),
        read(WORK_URL,checkedWork).then(data=>{journalErrors.work=null;work=data;renderWork();}).catch(error=>{journalErrors.work=error;renderWork(error);}),
        read(RECOVERY_URL,checkedRecovery).then(data=>{journalErrors.recovery=null;recovery=data;renderRecovery();}).catch(error=>{journalErrors.recovery=error;renderRecovery(error);}),
        read(PIPELINE_URL,checkedPipeline).then(data=>{journalErrors.pipeline=null;pipelineWarning=progressRejection(pipeline,data,true);if(!pipelineWarning)pipeline=data;}).catch(error=>{journalErrors.pipeline=error;}),
        read(MONITOR_URL,checkedMonitor).then(data=>{journalErrors.monitor=null;monitorWarning=progressRejection(monitor,data);if(!monitorWarning)monitor=data;}).catch(error=>{journalErrors.monitor=error;})
      ]);
    }finally {
      lastChecked=Date.now();renderPlant();inFlight=false;$('refresh').disabled=false;$('refresh').textContent='Refresh status';schedule();
      // hand the validated journals to the company map (no extra requests); a copy, so the map cannot alter them
      try{document.dispatchEvent(new CustomEvent('roof:journals',{detail:structuredClone({snapshot,qualification,work,recovery,pipeline,monitor,checkedAt:lastChecked,
        reviewModels:snapshot?snapshot.models.filter(needsReview).map(row=>row.model):[],
        scopedReview:{qualification:qualification?qualification.models.filter(needsReview).map(row=>row.model):[],recovery:recovery?recovery.models.filter(needsReview).map(row=>row.model):[]},
        batch:productionBadge,
        unavailable:Object.keys(journalErrors).filter(key=>journalErrors[key]),notPublished:Object.keys(journalErrors).filter(key=>journalErrors[key]?.status===404)})}));}catch(error){console.warn('Company map update skipped',error);}
    }
  }
  $('refresh').addEventListener('click',refresh);$('filters').addEventListener('submit',event=>event.preventDefault());
  for(const id of ['search','team','status'])$(id).addEventListener(id==='search'?'input':'change',renderCards);
  document.addEventListener('visibilitychange',()=>{renderPlant();schedule();});
  renderPlant();
  refresh();
})();
