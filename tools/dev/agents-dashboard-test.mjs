import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {testServer} from './ui-test-server.mjs';

const STATUS_URL='https://raw.githubusercontent.com/musabtheone11/roof-measure/roof-cloud-status/latest-status.json';
const QUALIFICATION_URL='https://raw.githubusercontent.com/musabtheone11/roof-measure/roof-cloud-status/latest-qualification.json';
const WORK_URL='https://raw.githubusercontent.com/musabtheone11/roof-measure/roof-cloud-status/latest-work.json';
const RECOVERY_URL='https://raw.githubusercontent.com/musabtheone11/roof-measure/roof-cloud-status/latest-recovery.json';
const PIPELINE_URL='https://raw.githubusercontent.com/musabtheone11/roof-measure/roof-cloud-status/latest-pipeline.json';
const MONITOR_URL='https://raw.githubusercontent.com/musabtheone11/roof-measure/roof-cloud-status/latest-monitor.json';
const RECOVERY_MODELS=['free/drex-v2.0','free/gemini-4-hydrogen','free/hy4-flash'];
const artifacts=path.resolve('.devcache/agents-dashboard');
await fs.mkdir(artifacts,{recursive:true});
const now=Date.now(),teams=['Roof measurement engineering','Sketch and document interpretation','Independent verification','Reports and visual layout','Reference data','Real-case testing','Operations'];
const statuses=['complete','running','blocked','disabled','needs-human','queued'];
const unavailableModels=['claude-fable-5.1','free/jev-1.13','gemini-3.1-pro','gpt-5.6-terra','gpt-6-astra','gpt-6-luna-decisions','gpt-6.1-sol','kimi-k3','subq-snap-preview'];
const fixture={schemaVersion:1,repository:'musabtheone11/roof-measure',generatedAt:new Date(now).toISOString(),sourceRevision:'a'.repeat(40),
  run:{id:'12345',attempt:2,url:'https://github.com/musabtheone11/roof-measure/actions/runs/12345',pipelineResult:'success',startedAt:new Date(now-60_000).toISOString()},
  reportArtifact:{available:true,url:'https://github.com/musabtheone11/roof-measure/actions/runs/12345#artifacts'},
  evaluation:{status:'review-required',attempted:12,diagnosticPasses:9,generatedCustomerPDFs:12,fieldAccuracyValidated:false},
  fleet:{mode:'all-models',catalogCheckedAt:new Date(now-3600_000).toISOString(),catalogHash:'b'.repeat(64),rosterCount:45,assignedCount:45,attemptedCount:30,validCount:15,blockedCount:8,reviewedCount:12,unavailableModels},
  scope:'SYNTHETIC DASHBOARD TEST FIXTURE — these are illustrative statuses, not live agent activity or field accuracy evidence.',
  models:Array.from({length:45},(_,index)=>({model:`fixture/model-${String(index+1).padStart(2,'0')}${index===44?'-with-a-long-explicit-model-identifier-for-responsive-layout':''}`,team:teams[index%teams.length],role:index%teams.length===0?'geometry-engineer':'evidence-reviewer',
    task:index%teams.length===0?'Confirm shared edges, closed facet polygons and independently calculated plan and sloped areas.':'Cross-check the recorded evidence, identify missing information and produce a traceable review for the next team.',
    reviewerModel:`fixture/model-${String((index+1)%45+1).padStart(2,'0')}`,status:statuses[index%statuses.length],contributionValidated:[0,4].includes(index%statuses.length),reviewStatus:index%3===0?'complete':'pending',
    ...(index%statuses.length===2||index%statuses.length===3?{code:'CLOUD_SECRET_NOT_CONFIGURED'}:{}),decision:index%statuses.length===0?'revise':null,reportedUsd:index%statuses.length===0?.0007:null}))};
const server=await testServer(process.argv[2]);
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
  const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  const errors=[],unexpected=[],requests=[],qualificationRequests=[],workRequests=[],recoveryRequests=[];
  let response={status:200,body:fixture},qualificationResponse={status:404,body:{error:'No synthetic subscription journal'}},workResponse={status:404,body:{error:'No synthetic work journal'}},recoveryResponse={status:404,body:{error:'No synthetic recovery journal'}};
  await context.route('**/*',async route=>{
    const url=route.request().url();
    if(url===STATUS_URL) {
      requests.push({url,method:route.request().method(),headers:route.request().headers()});
      await route.fulfill({status:response.status,contentType:'application/json',body:JSON.stringify(response.body)});
    } else if(url===QUALIFICATION_URL) {
      qualificationRequests.push({url,method:route.request().method(),headers:route.request().headers()});
      const next=typeof qualificationResponse==='function'?await qualificationResponse():qualificationResponse;
      await route.fulfill({status:next.status,contentType:'application/json',body:JSON.stringify(next.body)});
    } else if(url===WORK_URL) {
      workRequests.push({url,method:route.request().method(),headers:route.request().headers()});
      await route.fulfill({status:workResponse.status,contentType:'application/json',body:JSON.stringify(workResponse.body)});
    } else if(url===RECOVERY_URL) {
      recoveryRequests.push({url,method:route.request().method(),headers:route.request().headers()});
      await route.fulfill({status:recoveryResponse.status,contentType:'application/json',body:JSON.stringify(recoveryResponse.body)});
    } else if(url===PIPELINE_URL||url===MONITOR_URL) {
      await route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({error:'No synthetic pipeline journal'})});
    } else if(new URL(url).origin===new URL(server.baseURL).origin)await route.continue();
    else {unexpected.push(url);await route.abort();}
  });
  async function open({clock=false,visibility=clock}={}) {
    const page=await context.newPage();page.setDefaultTimeout(10_000);page.on('pageerror',error=>errors.push(error.message));
    // the company map catches its own errors so the rest of the page keeps working; a caught error is still a test failure
    page.on('console',message=>{if(/^Company map /.test(message.text()))errors.push(message.text());});
    if(clock)await page.clock.install({time:new Date(now)});
    if(visibility)await page.addInitScript(()=>Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>window.__fixtureVisibility||'visible'}));
    const document=await page.goto(server.baseURL+'/agents.html');
    assert.equal(document.status(),200,'The actual app server must serve agents.html.');
    return page;
  }
  async function loaded(page,count=45) {await page.waitForFunction(expected=>document.querySelectorAll('.agent-card').length===expected,count);}
  async function refresh(page,next) {
    response=next;
    const network=page.waitForResponse(STATUS_URL);
    await page.click('#refresh');await network;
    await page.waitForFunction(()=>!document.querySelector('#refresh').disabled);
  }
  async function noClipping(page) {
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Dashboard must not scroll horizontally.');
    const outside=await page.locator('.agent-card,.agent-card .badge').evaluateAll(elements=>elements.filter(element=>{
      const box=element.getBoundingClientRect();return box.left<0||box.right>innerWidth;
    }).length);
    assert.equal(outside,0,'Cards and status labels must fit the viewport.');
  }

  const page=await open();await loaded(page);
  assert.equal(await page.locator('h1').innerText(),'Roof agent activity');
  // One line near the top says what the page is: published results and evidence, not an agent runner or live work.
  assert.equal(await page.locator('#page-purpose').innerText(),'This page shows published results and their evidence. It does not run agents, and nothing on it is live work; “Live run” only means a run’s latest published heartbeat is recent.');
  assert.equal(await page.evaluate(()=>document.querySelector('#page-purpose').parentElement===document.querySelector('h1').parentElement),true,'The line sits with the page title.');
  assert.match(await page.locator('#scope').innerText(),/SYNTHETIC DASHBOARD TEST FIXTURE/);
  assert.equal(await page.locator('.coverage-item').first().locator('strong').innerText(),'45');
  assert.equal(await page.locator('.coverage-item[data-kind="running"] strong').innerText(),'8');
  assert.equal(await page.locator('.coverage-item[data-kind="valid"] strong').innerText(),'15');
  assert.equal(await page.locator('.coverage-item[data-kind="failed"] strong').innerText(),'0');
  assert.match(await page.locator('#fleet-coverage').innerText(),/Assigned: 45 · Inference attempted: 30/);
  assert.match(await page.locator('#fleet-coverage').innerText(),/do not establish roofing accuracy/);
  assert.match(await page.locator('#qualification-notice').innerText(),/No subscription run journal has been published/);
  assert.match(await page.locator('#work-notice').innerText(),/No productive engineering work journal has been published/);
  assert.equal(await page.locator('#work-content').isVisible(),false,'Missing work records must not invent task or fix counts.');
  assert.match(await page.locator('#recovery-notice').innerText(),/No targeted recovery journal has been published/);
  assert.equal(await page.locator('#recovery-content').isVisible(),false);
  assert.equal(await page.locator('#unavailable-count').innerText(),'(9)');
  await page.click('#unavailable-models > summary');
  assert.deepEqual(await page.locator('#unavailable-list li').allTextContents(),unavailableModels);
  assert.match(await page.locator('#unavailable-models').innerText(),/They were not attempted; no substitute model was used/);
  assert.equal(await page.locator('.agent-card').count(),45,'Documented unavailable IDs must remain separate from assigned models.');
  assert.equal(await page.locator('.coverage-item').first().locator('strong').innerText(),'45');
  assert.match(await page.locator('#fleet-coverage').innerText(),/Assigned: 45 · Inference attempted: 30/);
  await page.locator('#unavailable-models').evaluate(element=>element.scrollIntoView({block:'start'}));
  await page.screenshot({path:path.join(artifacts,'unavailable-catalog-models.png')});
  await page.setViewportSize({width:390,height:844});await noClipping(page);
  await page.setViewportSize({width:1440,height:1000});
  await page.click('#unavailable-models > summary');await page.evaluate(()=>scrollTo(0,0));
  assert.equal(await page.locator('#run-link').getAttribute('href'),fixture.run.url);
  assert.equal(await page.locator('#evidence-link').getAttribute('href'),fixture.reportArtifact.url);
  assert.match(await page.locator('.agent-card').first().innerText(),/Independent reviewer\nfixture\/model-02/);
  assert.match(await page.locator('.agent-card').first().innerText(),/Recorded review status: Complete/);
  await noClipping(page);
  await page.screenshot({path:path.join(artifacts,'desktop-overview.png')});
  await page.locator('#team-heading').evaluate(element=>element.scrollIntoView({block:'start'}));
  await page.screenshot({path:path.join(artifacts,'desktop-teams.png')});
  await page.setViewportSize({width:390,height:844});await noClipping(page);
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(artifacts,'mobile-overview.png')});
  await page.locator('.agent-card').first().scrollIntoViewIfNeeded();await page.screenshot({path:path.join(artifacts,'mobile-agent.png')});
  await page.setViewportSize({width:1440,height:1000});

  await page.fill('#search','fixture/model-14');await loaded(page,2);
  // Search includes the reviewer assignment, so both author14 and author13 match.
  assert.match(await page.locator('#shown').innerText(),/Showing 2 of 45/);
  await page.fill('#search','');await page.selectOption('#team',teams[0]);await loaded(page,fixture.models.filter(model=>model.team===teams[0]).length);
  await page.selectOption('#team','');await page.selectOption('#status','blocked');await loaded(page,8);
  assert.equal(await page.locator('.agent-card:not([data-status="blocked"])').count(),0);
  await page.selectOption('#status','');await loaded(page);

  const retained={...fixture,evaluation:{...fixture.evaluation,evidenceMode:'retained-baseline',generatedCustomerPDFs:0,retainedCustomerPDFs:12}};
  await refresh(page,{status:200,body:retained});await loaded(page,45);
  assert.match(await page.locator('#evaluation').innerText(),/Retained baseline.*12 retained reports.*0 newly generated reports/);
  const legacy={...fixture,models:[{model:'gpt-6.2-astra',role:'critique',status:'complete',decision:'revise'},{model:'claude-opus-5.5',role:'ceo',status:'disabled'}]};delete legacy.fleet;
  await refresh(page,{status:200,body:legacy});await loaded(page,2);
  assert(await page.locator('#legacy').isVisible());
  assert.match(await page.locator('#legacy').innerText(),/models absent from this record are not counted/);
  assert.equal(await page.locator('.coverage-item').first().locator('strong').innerText(),'2');
  assert.equal(await page.locator('#fleet-coverage').isVisible(),false);
  assert.equal(await page.locator('#unavailable-models').isVisible(),false);
  assert.equal(await page.locator('#unavailable-list li').count(),0);
  assert.match(await page.locator('.agent-card').first().innerText(),/Independent reviewer\nNot recorded/);
  assert.equal(await page.locator('.agent-card').first().getAttribute('data-status'),'complete');

  const blocked={...fixture,fleet:{...fixture.fleet,attemptedCount:0,validCount:0,blockedCount:45,reviewedCount:0},models:fixture.models.map(model=>({...model,status:'blocked',contributionValidated:false,code:'CLOUD_SECRET_NOT_CONFIGURED',decision:null,reportedUsd:null}))};
  await refresh(page,{status:200,body:blocked});await loaded(page);
  assert.match(await page.locator('#connection').innerText(),/No model is recorded as running\. 45 blocked/);
  assert.equal(await page.locator('.coverage-item[data-kind="running"] strong').innerText(),'0');
  assert.match(await page.locator('#fleet-coverage').innerText(),/Inference attempted: 0/);
  assert.equal(await page.locator('.blocker code').count(),45);
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(artifacts,'all-blocked.png')});
  const deferred={...blocked,models:blocked.models.map((model,index)=>({...model,status:'deferred',code:index%2?'BUDGET_LIMIT':'CYCLE_REQUEST_LIMIT'}))};
  await refresh(page,{status:200,body:deferred});await loaded(page);
  assert.equal(await page.locator('.badge[data-state="deferred"]').count(),45);
  assert.equal(await page.locator('.coverage-item[data-kind="running"] strong').innerText(),'0');
  assert.match(await page.locator('#coverage-note').innerText(),/45 deferred \(not running\)/);
  assert.match(await page.locator('.blocker').first().innerText(),/bounded request limit/);
  await refresh(page,{status:503,body:{error:'Synthetic test outage'}});
  assert.equal(await page.locator('#agents .agent-card').count(),45,'A refresh failure must retain and identify the last known record.');
  assert.match(await page.locator('#connection').innerText(),/last successfully loaded record remains/);
  assert.equal(await page.locator('#connection').getAttribute('data-kind'),'error');

  const unavailable=await open();
  await unavailable.waitForFunction(()=>document.querySelector('#connection').dataset.kind==='error');
  assert.equal(await unavailable.locator('.agent-card').count(),0);
  assert.equal(await unavailable.locator('.coverage-item').count(),0,'Unknown activity must not be represented by fabricated zeros.');
  assert.match(await unavailable.locator('#empty').innerText(),/Agent status is unavailable/);
  // A roster that could not be read is said in words on the company map; a dash, never a zero, stands where its counts would be.
  await unavailable.waitForFunction(()=>document.querySelector('#company-map').getAttribute('aria-busy')==='false');
  assert.equal(await unavailable.locator('#cm-calls-count').innerText(),'—','A failed roster read must not show "0 waiting".');
  assert.match(await unavailable.locator('#cm-calls').innerText(),/roster could not be read[\s\S]*failed read, not an empty list/i);
  assert.doesNotMatch(await unavailable.locator('#cm-calls').innerText(),/Nothing is waiting/);
  assert.match(await unavailable.locator('#cm-chip-valid').innerText(),/roster could not be read/i);
  assert.match(await unavailable.locator('#cm-hub-sub').innerText(),/roster could not be read/i);
  assert.deepEqual(await unavailable.locator('#company-map .cm-count').allInnerTexts(),Array(8).fill('—'),'No department may show "0 models" when the roster was not read.');
  // Deliberately changed: the stat row no longer lists the roster size (the owner asked that it not be featured), so three counts remain.
  assert.deepEqual(await unavailable.locator('#cm-stat-dept,#cm-stat-teams,#cm-stat-reviews').allInnerTexts(),['—','—','—'],'No header count, including departments, may be a number without a roster.');
  assert.equal(await unavailable.locator('#company-map .cm-stats dd').count(),3);
  assert.match(await unavailable.locator('#company-map .cm-foot').first().innerText(),/roster could not be read/i);
  // Deliberately changed: the per-journal rows are folded under the five "Always on" rows, so they are read from that list.
  // The failed read is still said in words on the face of the map: under the departments, and beside the folded list.
  assert.match(await unavailable.locator('#cm-journals').evaluate(element=>element.textContent),/Roster journallatest-status\.jsoncould not be read/i);
  assert.match(await unavailable.locator('#cm-gaps').innerText(),/^The full-roster journal could not be read, so its results are not included\./);
  assert(await unavailable.locator('#cm-gaps').isVisible(),'A journal that could not be read is named in visible words.');
  assert.match(await unavailable.locator('#cm-journals-sum').innerText(),/journal read failed/);
  assert.match(await unavailable.locator('#cm-always').innerText(),/Status journal[\s\S]*reads failed/i);
  assert.equal(await unavailable.locator('#recovery-badge').innerText(),'Not published','The recovery badge is words until a recovery record is read.');
  assert.doesNotMatch(await unavailable.locator('body').innerText(),/3 selected routes/i,'The page must not state a route count no record supplied.');
  await unavailable.screenshot({path:path.join(artifacts,'unavailable.png')});await unavailable.close();

  const stale={...fixture,generatedAt:new Date(now-4*24*3600_000).toISOString(),models:fixture.models.map(model=>({...model,status:'running'}))};
  await refresh(page,{status:200,body:stale});
  assert.match(await page.locator('#connection').innerText(),/Status freshness needs review/);
  assert.match(await page.locator('#connection').innerText(),/not current activity/);
  const unsafe={...fixture,run:{...fixture.run,url:'javascript:alert(1)'},reportArtifact:{available:true,url:'https://example.invalid/evidence'},models:[{...fixture.models[0],model:'fixture/<img src=x onerror="alert(1)">',team:'<script>not executable</script>',task:'<img src=x onerror="alert(1)">',reviewerModel:'fixture/<img src=x onerror="alert(1)">'}]};
  await refresh(page,{status:200,body:unsafe});await loaded(page,1);
  assert.equal(await page.locator('img,script:not([src="agents.js"]):not([src="company-map.js"])').count(),0,'Public strings must remain inert text.');
  assert.match(await page.locator('#company-map .cm-agent').first().innerText(),/<img src=x onerror="alert\(1\)">/,'The company map shows unsafe names as text.');
  assert.match(await page.locator('.reviewer-note').innerText(),/independence is not established/);
  assert.match(await page.locator('#run-link').getAttribute('href'),/actions\/workflows\/roof-cloud.yml$/);
  assert.equal(await page.locator('#evidence-link').getAttribute('href'),null);
  await noClipping(page);

  // Reproduce the misleading seven-complete/eighteen-valid snapshot. Accepted
  // proposals that still need review must never appear as execution failures.
  const fullRoster={...fixture,generatedAt:new Date(now-2*3600_000).toISOString(),sourceRevision:'b'.repeat(40),
    run:{...fixture.run,id:'77777',url:'https://github.com/musabtheone11/roof-measure/actions/runs/77777',startedAt:new Date(now-2*3600_000-60_000).toISOString()},
    fleet:{...fixture.fleet,rosterCount:51,assignedCount:51,attemptedCount:24,validCount:18,blockedCount:27,reviewedCount:13},
    models:Array.from({length:51},(_,index)=>({...fixture.models[index%45],model:`fixture/full-roster-${String(index+1).padStart(2,'0')}`,
      status:index<7?'complete':index<18?'needs-human':index<24?'failed':'blocked',contributionValidated:index<18,
      reviewStatus:index<13?'complete':'pending',decision:index<7?'pass':index<18?'needs-human':null,
      code:index<18?null:index<24?'INVALID_AGENT_OUTPUT':'MODEL_RECONCILIATION_REQUIRED'}))};
  const pilot={schemaVersion:1,repository:'musabtheone11/roof-measure',executionProfile:'allowance-qualification',generatedAt:new Date(now).toISOString(),sourceRevision:'c'.repeat(40),
    run:{id:'88888',attempt:1,url:'https://github.com/musabtheone11/roof-measure/actions/runs/88888',pipelineResult:'success'},
    summary:{selectedCount:3,attemptedCount:3,validCount:3,reviewedCount:2},scope:'SYNTHETIC SUBSCRIPTION TEST FIXTURE — three selected models; no full-roster or field-accuracy claim.',
    models:['free/gpt-6-luna','free/qwen-3.8-max','free/minimax-m3.1-flash'].map((model,index)=>({model,status:index===2?'needs-human':'complete',attempted:true,contributionValidated:true,reviewStatus:index===2?'pending':'complete'}))};
  let releaseQualification;
  qualificationResponse=()=>new Promise(resolve=>{releaseQualification=()=>resolve({status:200,body:pilot});});
  response={status:200,body:fullRoster};await page.click('#refresh');await loaded(page,51);
  assert(await page.locator('#refresh').isDisabled(),'The full roster must render even while its optional journal is still loading.');
  releaseQualification();await page.waitForFunction(()=>!document.querySelector('#refresh').disabled);
  assert.equal(await page.locator('.coverage-item[data-kind="valid"] strong').innerText(),'18');
  assert.equal(await page.locator('.coverage-item[data-kind="review"] strong').innerText(),'11');
  assert.equal(await page.locator('.coverage-item[data-kind="failed"] strong').innerText(),'6');
  assert.equal(await page.locator('.coverage-item[data-kind="blocked"] strong').innerText(),'27');
  assert.match(await page.locator('#coverage-note').innerText(),/7 with lifecycle “complete”/);
  assert.equal(await page.locator('.agent-card[data-valid="true"]').count(),18);
  const needsHuman=page.locator('.agent-card[data-status="review"]');
  assert.equal(await needsHuman.count(),11);
  assert.equal(await needsHuman.locator('.badge[data-kind="valid"]').count(),11);
  assert.equal(await needsHuman.locator('.badge[data-kind="failed"]').count(),0);
  assert.equal(await page.locator('#source-link').innerText(),'Source '+'b'.repeat(40));
  assert.equal(await page.locator('#source-link').getAttribute('href'),'https://github.com/musabtheone11/roof-measure/commit/'+'b'.repeat(40));
  assert.match(await page.locator('#run-link').innerText(),/Run #77777/);
  assert.match(await page.locator('#age').innerText(),/2 hours/);
  assert.match(await page.locator('#qualification-counts').innerText(),/Selected: 3 · Inference attempted: 3 · Valid contributions: 3 · Reviews completed: 2/);
  assert.equal(await page.locator('#qualification-models li').count(),3);
  assert.equal(await page.locator('.agent-card').count(),51,'The scoped subscription pilot must not replace the full roster.');
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(artifacts,'contribution-clarity-desktop.png')});
  await page.setViewportSize({width:390,height:844});await noClipping(page);
  await page.locator('#coverage').evaluate(element=>element.scrollIntoView({block:'start'}));await page.screenshot({path:path.join(artifacts,'contribution-clarity-mobile.png')});
  await page.setViewportSize({width:1440,height:1000});
  await page.locator('.agent-card[data-status="review"]').first().evaluate(element=>element.scrollIntoView({block:'start'}));
  await page.screenshot({path:path.join(artifacts,'valid-contribution-review-needed.png')});
  await page.selectOption('#status','valid');await loaded(page,18);
  await page.selectOption('#status','review');await loaded(page,11);
  await page.selectOption('#status','failed');await loaded(page,6);
  await page.selectOption('#status','blocked');await loaded(page,27);
  await page.selectOption('#status','');await loaded(page,51);
  const broad={...pilot,executionProfile:'allowance-roster',summary:{selectedCount:23,attemptedCount:23,validCount:20,reviewedCount:18},
    scope:'SYNTHETIC SUBSCRIPTION ROSTER TEST FIXTURE — twenty-three selected subscription models only.',
    models:Array.from({length:23},(_,index)=>({model:`fixture/free-model-${index+1}`,status:index<20?'needs-human':'failed',attempted:true,contributionValidated:index<20,reviewStatus:index<18?'complete':'pending'}))};
  qualificationResponse={status:200,body:broad};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#qualification-profile').innerText(),/Subscription roster/);
  assert.match(await page.locator('#qualification-counts').innerText(),/Selected: 23.*Valid contributions: 20/);
  assert.equal(await page.locator('#qualification-models li').count(),23);
  assert.equal(await page.locator('.agent-card').count(),51);
  qualificationResponse={status:503,body:{error:'Synthetic subscription outage'}};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#qualification-notice').innerText(),/last loaded record remains/);
  assert.match(await page.locator('#qualification-counts').innerText(),/Selected: 23/);
  assert.equal(await page.locator('.agent-card').count(),51);
  assert.notEqual(await page.locator('#connection').getAttribute('data-kind'),'error','An optional journal failure must not fail the full-roster journal.');
  const noResults={...broad,run:{...broad.run,pipelineResult:'failure'},summary:{selectedCount:0,attemptedCount:0,validCount:0,reviewedCount:0},models:[]};
  qualificationResponse={status:200,body:noResults};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#qualification-notice').innerText(),/No model results published/);
  assert.match(await page.locator('#qualification-counts').innerText(),/Selected: 0/);
  assert.equal(await page.locator('.agent-card').count(),51);
  qualificationResponse={status:200,body:{...noResults,run:{...noResults.run,pipelineResult:'success'}}};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#qualification-notice').innerText(),/Could not refresh this scoped run/);
  assert.match(await page.locator('#qualification-run').innerText(),/pipeline Failure/,'An invalid empty-success record must not replace the last honest failure.');

  // Productive work is a third journal: questions, models and task outputs are
  // separate counts, and none of those imply implemented or released fixes.
  const work={schemaVersion:1,repository:'musabtheone11/roof-measure',executionProfile:'allowance-work',generatedAt:new Date(now).toISOString(),sourceRevision:'d'.repeat(40),
    run:{id:'99999',attempt:1,url:'https://github.com/musabtheone11/roof-measure/actions/runs/99999',pipelineResult:'success'},
    reportArtifact:{available:true,url:'https://github.com/musabtheone11/roof-measure/actions/runs/99999#artifacts'},
    summary:{uniqueModels:3,workItems:4,authorTasks:4,reviewTasks:4,dispatchedTasks:7,validatedTasks:6,independentlyReviewed:2,awaitingIndependentReview:2,failed:1,completedFixes:0},
    models:[{model:'free/gpt-6-luna',taskCount:3,validatedTaskCount:3},{model:'free/qwen-3.8-max',taskCount:2,validatedTaskCount:2},{model:'free/minimax-m3.1-flash',taskCount:2,validatedTaskCount:1}],
    scope:'SYNTHETIC PRODUCTIVE WORK FIXTURE — accepted proposals and review outputs; zero implemented or released fixes.',
    cases:[{caseId:'case-'+'1'.repeat(24),category:'edge-fit-drift',sourceKind:'synthetic',authorModel:'free/qwen-3.8-max',reviewerModel:'free/gemini-3.8-flash',outcome:'needs-human'},
      {caseId:'case-'+'2'.repeat(24),category:'facet-topology',model:'free/qwen-3.8-max',promptVersion:'organization-v2-compact',outcome:'rejected'},
      {caseId:'not-a-case-id',authorModel:'free/gpt-6-luna',outcome:'accepted'}],
    caseWork:{workItems:[{prompt:'SYNTHETIC_PRIVATE_PACKET_SENTINEL'}]},allowance:{remainingUnits:987654321},budget:{walletBalance:'SYNTHETIC_PRIVATE_BALANCE'}};
  qualificationResponse={status:200,body:broad};workResponse={status:200,body:work};await refresh(page,{status:200,body:fullRoster});
  assert.equal(await page.locator('#work-counts [data-metric="workItems"] dd').innerText(),'4');
  assert.equal(await page.locator('#work-counts [data-metric="uniqueModels"] dd').innerText(),'3');
  assert.equal(await page.locator('#work-counts [data-metric="validatedTasks"] dd').innerText(),'6');
  // Deliberately changed: the journal cannot count implemented fixes (the page refuses any record that claims one),
  // so a "Completed fixes 0" tile was a number that could never change. The page now shows no fix count at all.
  assert.equal(await page.locator('#work-counts [data-metric="completedFixes"]').count(),0,'No "Completed fixes" count may be shown: no record can back it.');
  assert.doesNotMatch(await page.locator('#productive-work').innerText(),/completed fixes/i);
  assert.match(await page.locator('#productive-work .work-release-note').innerText(),/does not count implemented fixes/);
  assert.equal(await page.locator('#work-counts [data-metric="independentlyReviewed"] dd').innerText(),'2 of 4','Reviewed questions are counted out of the questions.');
  // Deliberately changed: each count now names its unit and what it is counted out of.
  assert.match(await page.locator('#work-task-counts').innerText(),/Author tasks: 4 · Review tasks: 4 · Failed tasks: 1 of 8 · Questions awaiting independent review: 2 of 4/);
  assert.match(await page.locator('#work-models').evaluate(element=>element.textContent),/3 recorded tasks · 3 validated outputs/);
  assert.match(await page.locator('#work-models').evaluate(element=>element.textContent),/2 recorded tasks · 1 validated output(?!s)/,'One validated output is singular.');
  assert.equal(await page.locator('#work-models li').count(),3);
  // Rows with a case record name its id as text; the audit viewer is local, so nothing here links to it.
  assert.deepEqual(await page.locator('#work-models li .work-cases').allTextContents(),[`Case records case-${'1'.repeat(24)}, case-${'2'.repeat(24)}`],'Only the qwen row has case records; an invalid id is dropped.');
  assert.equal(await page.locator('#work-models a').count(),0);
  assert.match(await page.locator('#work-source').innerText(),new RegExp('d'.repeat(40)));
  assert.match(await page.locator('#work-run').innerText(),/Run #99999/);
  assert.equal(await page.locator('#work-evidence').getAttribute('href'),work.reportArtifact.url);
  assert.equal(await page.locator('.agent-card').count(),51);
  assert.equal(await page.locator('#qualification-models li').count(),23);
  assert.doesNotMatch(await page.locator('body').innerText(),/SYNTHETIC_PRIVATE_PACKET_SENTINEL|987654321|SYNTHETIC_PRIVATE_BALANCE/);
  await page.locator('#productive-work').evaluate(element=>element.scrollIntoView({block:'start'}));await page.screenshot({path:path.join(artifacts,'productive-work-desktop.png')});
  await page.setViewportSize({width:390,height:844});await noClipping(page);await page.locator('#productive-work').evaluate(element=>element.scrollIntoView({block:'start'}));await page.screenshot({path:path.join(artifacts,'productive-work-mobile.png')});
  await page.setViewportSize({width:1440,height:1000});
  workResponse={status:503,body:{error:'Synthetic work outage'}};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#work-notice').innerText(),/last loaded record remains/);
  assert.equal(await page.locator('#work-counts [data-metric="workItems"] dd').innerText(),'4');
  assert.equal(await page.locator('.agent-card').count(),51);assert.equal(await page.locator('#qualification-models li').count(),23);
  workResponse={status:200,body:{...work,summary:{...work.summary,completedFixes:6}}};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#work-notice').innerText(),/Could not refresh/);
  assert.equal(await page.locator('#work-counts [data-metric="completedFixes"]').count(),0,'Validated outputs must not turn into fictitious completed fixes.');
  assert.doesNotMatch(await page.locator('body').innerText(),/\b6 (completed|implemented) fixes|completed fixes/i,'A record claiming six completed fixes is refused and no fix count appears.');
  assert.equal(await page.locator('#work-counts [data-metric="workItems"] dd').innerText(),'4','The refused record must not replace the last accepted work record.');
  const failedWork={...work,run:{...work.run,pipelineResult:'failure'},models:[],summary:Object.fromEntries(Object.keys(work.summary).map(key=>[key,0]))};
  workResponse={status:200,body:failedWork};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#work-notice').innerText(),/No productive work questions were recorded/);
  assert.equal(await page.locator('#work-models li').count(),0);assert.equal(await page.locator('.agent-card').count(),51);assert.equal(await page.locator('#qualification-models li').count(),23);
  workResponse={status:200,body:{...failedWork,run:{...failedWork.run,pipelineResult:'success'}}};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#work-notice').innerText(),/No productive work questions were recorded/);assert.match(await page.locator('#work-run').innerText(),/pipeline Success/);
  workResponse={status:200,body:{...failedWork,run:{...failedWork.run,pipelineResult:'success'},summary:{...failedWork.summary,workItems:4}}};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#work-notice').innerText(),/Questions were recorded, but no model task was dispatched/);
  assert.equal(await page.locator('#work-counts [data-metric="workItems"] dd').innerText(),'4');assert.equal(await page.locator('#work-counts [data-metric="uniqueModels"] dd').innerText(),'0');
  assert.equal(await page.locator('.agent-card').count(),51);assert.equal(await page.locator('#qualification-models li').count(),23);

  // A recovery check is a fourth journal for exactly three selected routes.
  // Its results cannot replace the23-model qualification, work or full roster.
  const recovery={schemaVersion:1,repository:'musabtheone11/roof-measure',executionProfile:'allowance-recovery',generatedAt:new Date(now).toISOString(),sourceRevision:'e'.repeat(40),
    run:{id:'33333',attempt:1,url:'https://github.com/musabtheone11/roof-measure/actions/runs/33333',pipelineResult:'success'},
    reportArtifact:{available:true,url:'https://github.com/musabtheone11/roof-measure/actions/runs/33333#artifacts'},
    summary:{selectedCount:3,attemptedCount:3,validCount:2,reviewedCount:2},scope:'SYNTHETIC TARGETED RECOVERY FIXTURE — three selected routes only; no whole-catalog or measurement approval.',
    models:RECOVERY_MODELS.map((model,index)=>({model,status:index===1?'failed':'needs-human',attempted:true,contributionValidated:index!==1,reviewStatus:index===1?'pending':'complete',code:index===1?'INVALID_AGENT_OUTPUT':null})),
    allowance:{remainingUnits:'SYNTHETIC_PRIVATE_RECOVERY_BALANCE'},packet:{prompt:'SYNTHETIC_PRIVATE_RECOVERY_PACKET'}};
  workResponse={status:200,body:work};recoveryResponse={status:200,body:recovery};await refresh(page,{status:200,body:fullRoster});
  assert(await page.locator('#qualification #recovery-heading').isVisible());
  // Deliberately changed: the journal publishes how many route records it holds, not how many were targeted, so the
  // typed-in "/ 3" and the fixed "3 selected routes" badge are gone. The badge and counts come from the record.
  assert.match(await page.locator('#recovery-counts').innerText(),/^Published route records: 3 · Inference attempted: 3 · Valid contributions: 2 · Reviews completed: 2$/);
  assert.equal(await page.locator('#recovery-badge').innerText(),'3 route records');
  assert.match(await page.locator('#recovery-models-heading').innerText(),/^Recovery route records \(3\)$/);
  assert.deepEqual(await page.locator('#recovery-models li code').allTextContents(),RECOVERY_MODELS);
  assert.equal(await page.locator('#recovery-source').innerText(),'Source '+'e'.repeat(40));
  assert.match(await page.locator('#recovery-run').innerText(),/Run #33333/);
  assert.equal(await page.locator('#recovery-evidence').getAttribute('href'),recovery.reportArtifact.url);
  assert.equal(await page.locator('.agent-card').count(),51);assert.equal(await page.locator('#qualification-models li').count(),23);
  assert.match(await page.locator('#qualification-counts').innerText(),/Selected: 23.*Valid contributions: 20/);
  assert.equal(await page.locator('#work-counts [data-metric="workItems"] dd').innerText(),'4');
  assert.equal(await page.locator('#work-models li').count(),3);
  assert.doesNotMatch(await page.locator('body').innerText(),/SYNTHETIC_PRIVATE_RECOVERY_BALANCE|SYNTHETIC_PRIVATE_RECOVERY_PACKET/);
  await page.locator('#recovery-models-heading').click();await page.locator('#qualification').evaluate(element=>element.scrollIntoView({block:'start'}));await page.screenshot({path:path.join(artifacts,'recovery-journal-desktop.png')});
  await page.setViewportSize({width:390,height:844});await noClipping(page);await page.locator('#recovery').evaluate(element=>element.scrollIntoView({block:'start'}));await page.screenshot({path:path.join(artifacts,'recovery-journal-mobile.png')});await page.setViewportSize({width:1440,height:1000});
  recoveryResponse={status:503,body:{error:'Synthetic recovery outage'}};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#recovery-notice').innerText(),/last loaded record remains/);
  assert.match(await page.locator('#recovery-counts').innerText(),/Published route records: 3 ·/);
  assert.equal(await page.locator('#recovery-badge').innerText(),'3 route records · last loaded');
  for(const invalid of [
    {...recovery,executionProfile:'allowance-roster'},
    {...recovery,sourceRevision:'not-a-source-revision'},
    {...recovery,models:[...recovery.models.slice(0,2),{...recovery.models[2],model:'free/qwen-3.8-max'}]},
    {...recovery,models:[recovery.models[0],recovery.models[0],recovery.models[2]]},
    {...recovery,models:recovery.models.slice(0,2),summary:{selectedCount:2,attemptedCount:2,validCount:1,reviewedCount:1}}
  ]){recoveryResponse={status:200,body:invalid};await refresh(page,{status:200,body:fullRoster});assert.match(await page.locator('#recovery-notice').innerText(),/Could not refresh/);assert.match(await page.locator('#recovery-counts').innerText(),/Published route records: 3 ·/);}
  // A scoped record whose run number and run link name different runs is refused, like the other provenance failures.
  for(const invalid of [{...recovery,run:{...recovery.run,id:'999'}},{...recovery,run:{...recovery.run,attempt:0}}]){recoveryResponse={status:200,body:invalid};await refresh(page,{status:200,body:fullRoster});assert.match(await page.locator('#recovery-notice').innerText(),/Could not refresh/);assert.match(await page.locator('#recovery-run').innerText(),/Run #33333 · attempt 1/);}
  const failedRecovery={...recovery,run:{...recovery.run,pipelineResult:'failure'},models:[],summary:{selectedCount:0,attemptedCount:0,validCount:0,reviewedCount:0}};
  recoveryResponse={status:200,body:failedRecovery};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#recovery-notice').innerText(),/No recovery model results were published/);
  assert.equal(await page.locator('#recovery-models li').count(),0);
  recoveryResponse={status:200,body:{...failedRecovery,run:{...failedRecovery.run,pipelineResult:'success'}}};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#recovery-notice').innerText(),/Could not refresh/);assert.match(await page.locator('#recovery-run').innerText(),/pipeline Failure/);
  recoveryResponse={status:200,body:{...recovery,run:{...recovery.run,pipelineResult:'failure'},models:recovery.models.slice(0,2),summary:{selectedCount:2,attemptedCount:2,validCount:1,reviewedCount:1}}};await refresh(page,{status:200,body:fullRoster});
  assert.match(await page.locator('#recovery-counts').innerText(),/^Published route records: 2 · Inference attempted: 2 · Valid contributions: 1 · Reviews completed: 1$/);
  assert.equal(await page.locator('#recovery-badge').innerText(),'2 route records','The badge follows the record, not a fixed "3 selected routes".');
  assert.match(await page.locator('#recovery-notice').innerText(),/did not succeed, so its record may be incomplete/);
  assert.doesNotMatch(await page.locator('body').innerText(),/3 selected routes|of 3 targets/i);
  assert.equal(await page.locator('.agent-card').count(),51);assert.equal(await page.locator('#qualification-models li').count(),23);assert.equal(await page.locator('#work-models li').count(),3);
  await page.close();

  // The company map counts each model by its newest published record. A newer subscription journal flips one
  // model from blocked to valid and one from valid to failed; the header, both rows and their run labels must
  // follow it, while the full-roster section keeps describing its own run.
  const flips={schemaVersion:1,repository:'musabtheone11/roof-measure',executionProfile:'allowance-roster',generatedAt:new Date(now-3600_000).toISOString(),sourceRevision:'e'.repeat(40),
    run:{id:'99999',attempt:1,url:'https://github.com/musabtheone11/roof-measure/actions/runs/99999',pipelineResult:'success'},
    summary:{selectedCount:3,attemptedCount:3,validCount:2,reviewedCount:1},scope:'SYNTHETIC SUBSCRIPTION TEST FIXTURE — three rows newer than the full roster.',
    models:[{model:'fixture/full-roster-29',status:'needs-human',attempted:true,contributionValidated:true,reviewStatus:'complete'},
      {model:'fixture/full-roster-36',status:'complete',attempted:true,contributionValidated:true,reviewStatus:'pending'},
      {model:'fixture/full-roster-01',status:'failed',attempted:true,contributionValidated:false,reviewStatus:'pending',code:'UPSTREAM_HTTP'}]};
  assert.deepEqual(['fixture/full-roster-29','fixture/full-roster-36','fixture/full-roster-01'].map(id=>fullRoster.models.find(row=>row.model===id)).map(row=>[row.status,row.contributionValidated]),[['blocked',false],['blocked',false],['complete',true]],'The fixture must start from two blocked rows and one valid row.');
  const mapReady=target=>target.waitForFunction(()=>!document.querySelector('#refresh').disabled&&document.querySelector('#company-map').getAttribute('aria-busy')==='false'&&/counted from each model/.test(document.querySelector('#cm-basis').textContent));
  const mapRow=(target,id)=>target.locator(`#company-map .cm-agent[data-model="${id}"]`);
  const mapText=target=>target.locator('#company-map').evaluate(element=>element.textContent.replace(/\s+/g,' '));
  response={status:200,body:fullRoster};qualificationResponse={status:200,body:flips};workResponse={status:404,body:{error:'No synthetic work journal'}};recoveryResponse={status:404,body:{error:'No synthetic recovery journal'}};
  const merged=await open();await loaded(merged,51);await mapReady(merged);
  // Deliberately changed: the chip gives the number of valid models from the records and no roster size beside it
  // ("N of 51" is gone at the owner's request). The number itself is unchanged: it still follows each model's newest record.
  assert.equal(await merged.locator('#cm-chip-valid').innerText().then(value=>value.toLowerCase()),'19 models valid','18 valid in the full run, plus two newer valid rows, minus one newer failure.');
  // Deliberately changed: where the count comes from is no longer a sentence above the departments. It is in the first
  // chip's tooltip and beside the folded journal list; a journal that is missing or unread is named under the departments.
  const basisWords=/^19 valid, counted from each model's latest record: 48 have nothing newer than the full run of [^·]+ \(48 paid, 0 subscription\) · 3 from the subscription run of [^·]+\.$/;
  assert.match(await merged.locator('#cm-basis').evaluate(element=>element.textContent),basisWords);
  assert.match(await merged.locator('#cm-chip-valid').evaluate(element=>element.parentElement.title),/^19 valid, counted from each model's latest record: [\s\S]*The recovery journal is not published, so its results are not included\.$/);
  assert.equal(await merged.locator('#cm-gaps').innerText(),'The recovery journal is not published, so its results are not included.');
  assert.equal(await merged.locator('#company-map .cm-top p').count(),1,'Above the departments there is the blueprint line and no explanatory sentence.');
  assert.equal(await merged.locator('#company-map .cm-top #cm-basis,#company-map .cm-top .cm-replay,#company-map .cm-top #cm-gaps').count(),0);
  assert.equal(await merged.evaluate(()=>Boolean(document.querySelector('.cm-board').compareDocumentPosition(document.querySelector('.cm-replay'))&Node.DOCUMENT_POSITION_FOLLOWING)),true,'The replay line sits under the departments.');
  // Deliberately changed: the hub line is shorter; that it counts latest records is in its tooltip and in the footnote.
  assert.equal(await merged.locator('#cm-hub-sub').innerText(),'3 attempted · 19 valid · 13 reviewed','The hub counts follow each model’s newest record: this roster fixture records no attempt flag, so the three newer rows are the attempts; row 01 lost its completed review and row 29 gained one.');
  assert.match(await merged.locator('#cm-hub-sub').getAttribute('title'),/latest published record/);
  assert.match(await merged.locator('#company-map .cm-note').innerText(),/each model’s latest record/);
  // No roster size as a headline or a denominator: no number element in the hub, no "models" stat, and no "of 51" anywhere on the map.
  assert.equal(await merged.locator('#cm-total,#cm-stat-models,#company-map .cm-hub-num').count(),0,'The hub has no headline number and the stat row has no roster size.');
  assert.doesNotMatch(await merged.locator('#company-map .cm-hub').evaluate(element=>element.textContent),/\b51\b/,'The hub must not show the roster size.');
  assert.doesNotMatch(await merged.locator('#company-map .cm-top').evaluate(element=>element.textContent),/\b51\b/,'The header must not show the roster size.');
  assert.doesNotMatch(await mapText(merged),/\bof 51\b/i,'The roster size is never a denominator on the map.');
  assert.doesNotMatch(await merged.locator('#company-map').evaluate(element=>[...element.querySelectorAll('[title]')].map(node=>node.title).join(' ')),/\bof 51\b/i);
  assert.deepEqual(await merged.locator('#company-map .cm-stats dt').allInnerTexts(),['departments','teams','reviews done']);
  assert.equal(await merged.locator('#cm-stat-reviews').innerText(),'13');
  assert.equal(await mapRow(merged,'fixture/full-roster-29').getAttribute('data-state'),'valid','A blocked model whose newer record is valid must not stay blocked.');
  assert.equal(await mapRow(merged,'fixture/full-roster-01').getAttribute('data-state'),'fail','A valid model whose newer record failed must not stay valid.');
  // Deliberately changed: a row is one line (dot, name, bar, reviewer). The status word and the run it comes from are no
  // longer printed on the row; they are in its tooltip and its aria-label, which are checked here instead of the row text.
  for(const attribute of ['title','aria-label']){
    assert.match(await mapRow(merged,'fixture/full-roster-29').getAttribute(attribute),/full-roster-29: valid · your review[\s\S]*subscription run #99999[\s\S]*records a completed review; that journal does not name the reviewer/i,attribute);
    assert.match(await mapRow(merged,'fixture/full-roster-01').getAttribute(attribute),/full-roster-01: failed[\s\S]*subscription run #99999/i,attribute);
    assert.match(await mapRow(merged,'fixture/full-roster-08').getAttribute(attribute),/full-roster-08: valid · your review[\s\S]*full run #77777[\s\S]*Independently reviewed by fixture\/model-09/i,`${attribute}: a model with no newer record names the full run.`);
    assert.match(await mapRow(merged,'fixture/full-roster-15').getAttribute(attribute),/full-roster-15: valid · not reviewed[\s\S]*Reviewer assigned: fixture\/model-16\. Review pending, not completed/i,attribute);
  }
  assert.match(await mapRow(merged,'fixture/full-roster-01').getAttribute('title'),/recorded reason UPSTREAM_HTTP/,'The record’s reason is in the tooltip.');
  const rowFaces=await merged.locator('#company-map .cm-agent').evaluateAll(rows=>rows.map(row=>({parts:[...row.children].map(child=>child.className),text:row.innerText.replace(/\s+/g,' ').trim(),height:row.getBoundingClientRect().height,
    nameLine:row.querySelector('.cm-model').getClientRects().length,tops:[...row.children].map(child=>{const box=child.getBoundingClientRect();return box.top+box.height/2;})})));
  assert(rowFaces.length>=12,'Both staffed departments list their rows.');
  for(const row of rowFaces){
    assert.deepEqual(row.parts,['cm-dot','cm-model','cm-bar','cm-rev'],'A model row is a dot, a name, a bar and a reviewer.');
    assert.match(row.text,/^fixture\/full-roster-\d\d( → fixture\/model-\d\d)?$/,'No status word, run or time is printed on the row face.');
    assert(row.height<=28&&row.nameLine===1&&Math.max(...row.tops)-Math.min(...row.tops)<3,`A model row is one line: ${JSON.stringify(row)}`);
  }
  assert.equal(await merged.locator('#company-map .cm-word,#company-map .cm-from,#company-map .cm-src,#company-map .cm-later,#company-map .cm-detail,#company-map .cm-flow').count(),0,'The two-line row parts are gone.');
  // The bar has four fixed widths for the row's status in its latest record; the reviewer is bright only for a completed review.
  const bar=id=>mapRow(merged,id).evaluate(row=>({kind:row.dataset.bar,share:Math.round(100*row.querySelector('.cm-bar i').getBoundingClientRect().width/row.querySelector('.cm-bar').getBoundingClientRect().width)}));
  assert.deepEqual(await bar('fixture/full-roster-29'),{kind:'full',share:100},'Valid in the newer record: a full bar.');
  assert.deepEqual(await bar('fixture/full-roster-08'),{kind:'full',share:100});
  assert.deepEqual(await bar('fixture/full-roster-01'),{kind:'fail',share:22},'Failed in the newer record: the short red bar.');
  assert.deepEqual(await bar('fixture/full-roster-22'),{kind:'fail',share:22});
  assert.equal(await mapRow(merged,'fixture/full-roster-08').locator('.cm-rev').getAttribute('data-review'),'complete','A completed review: the reviewer is bright.');
  assert.equal(await mapRow(merged,'fixture/full-roster-15').locator('.cm-rev').getAttribute('data-review'),'assigned','A reviewer that was only assigned is dim.');
  assert.equal(await mapRow(merged,'fixture/full-roster-08').locator('.cm-rev').innerText(),'→ fixture/model-09');
  assert.equal(await mapRow(merged,'fixture/full-roster-29').locator('.cm-rev').innerText(),'','No arrow when the record names no reviewer.');
  assert.notEqual(await mapRow(merged,'fixture/full-roster-08').locator('.cm-rev').evaluate(node=>getComputedStyle(node).color),await mapRow(merged,'fixture/full-roster-15').locator('.cm-rev').evaluate(node=>getComputedStyle(node).color));
  // Engineering holds roster rows 01, 08, 15, 22, 29, 36, 43 and 46. Full run: three valid (01, 08, 15), two reviewed (01, 08), one failed (22), four blocked.
  // Deliberately changed: the foot is the short earlier line again, from each model's newest record: valid contributions,
  // rows awaiting a person, and rows blocked or failed. A valid row may also await a person, so the three are not a sum;
  // the count of each model once under its own word, which the foot used to print, is now the foot's tooltip.
  assert.equal(await merged.locator('#company-map .cm-dept[data-role="engineering"] .cm-count').innerText(),'8 models');
  assert.equal(await merged.locator('#company-map .cm-dept[data-role="engineering"] .cm-foot').innerText(),'4 valid · 2 awaiting a person · 4 blocked or failed. 8 placed here by role name, not by a department key.','The card counts by each model’s newest record: 01 now failed, 29 and 36 now valid, 08 and 29 await the owner.');
  assert.match(await merged.locator('#company-map .cm-dept[data-role="engineering"] .cm-foot').getAttribute('title'),/^Each model once, by its latest record: 2 awaiting your review · 2 valid, not reviewed · 2 failed · 2 blocked — 4 of 8 valid, 2 of those reviewed\./);
  // Wires carry numbered nodes only: the "N out · N in" pills are gone.
  assert.equal(await merged.locator('#company-map .cm-wire-label').count(),0);
  assert.deepEqual(await merged.locator('#company-map svg.cm-wires text').allTextContents(),['01','02','03','04','05','06','07','08']);
  assert.doesNotMatch(await mapText(merged),/\d+ out · \d+ in/);
  // The map sits inside the page column, the hub is no taller than a department card, and the bottom row is compact.
  const frame=await merged.evaluate(()=>{const box=selector=>document.querySelector(selector).getBoundingClientRect(),main=document.querySelector('main'),style=getComputedStyle(main);
    return {left:box('#company-map').left-(box('main').left+parseFloat(style.paddingLeft)),right:(box('main').right-parseFloat(style.paddingRight))-box('#company-map').right,plant:box('#report-plant').width-box('#company-map').width,
      hub:box('.cm-hub').height,tallest:Math.max(...[...document.querySelectorAll('.cm-dept')].map(card=>card.getBoundingClientRect().height))};});
  assert(Math.abs(frame.left)<1&&Math.abs(frame.right)<1&&Math.abs(frame.plant)<1,`The map is as wide as the page column and the panel below it: ${JSON.stringify(frame)}`);
  assert(frame.hub<=320&&frame.hub<=frame.tallest+1,`The hub is back to its earlier size: ${JSON.stringify(frame)}`);
  assert.deepEqual(await merged.locator('#cm-always > li > strong').allInnerTexts(),['Report monitor','Model laboratory','APINEX model gateway','Status journal','This portal']);
  assert.equal(await merged.locator('#company-map .cm-journal-box').evaluate(element=>element.open),false,'The per-journal list is folded until asked for.');
  assert.equal(await merged.locator('#cm-journals > li').count(),6);
  assert(await merged.locator('#cm-feed > li').count()<=9,'Activity is the compact list.');
  // One age formatter: the roster panel, the map hub, the replay caption and the map's journal row give the same words for the same record.
  const rosterAge=(await merged.locator('#age').innerText()).replace(/^Published /,'');
  assert.equal(rosterAge,'2 hours ago');
  assert.match(await merged.locator('#cm-hub-source').innerText(),/\(2 hours ago\)/);
  // This fixture's reviewers are not roster models, so none of its 13 completed reviews can be replayed: the caption says
  // so with the record's own count instead of claiming there are no completed reviews.
  await merged.waitForFunction(()=>/completed reviews/.test(document.querySelector('#cm-replay').textContent));
  assert.equal(await merged.locator('#cm-replay').innerText(),'Roster run #77777 records 13 completed reviews, but none names a reviewer with a department here, so nothing is replayed.');
  assert.match(await merged.locator('#cm-journals').evaluate(element=>element.textContent),/Roster journallatest-status\.json2 hours ago/);
  assert.equal(await merged.locator('#shown').innerText(),'Showing 51 of 51 assignments');
  assert.equal(await merged.locator('#shown-source').innerText(),'Full-roster run #77777 · Published 2 hours ago','The card count names the run it counts and its age.');
  // The pill names its unit, and the header count of departments is counted from the roster, not typed in.
  assert.match(await merged.locator('#cm-calls-count').innerText(),/^\d+ models$/);
  assert.equal(await merged.locator('#cm-stat-dept').innerText(),'2 of 8','Only the departments that hold a model are counted as staffed.');
  // A roster card says what a newer journal records for the same model.
  assert.match(await merged.locator('.agent-card[data-model="fixture/full-roster-29"] .newer-record').innerText(),/^Newer record: Valid contribution · awaiting your decision · subscription run #99999 · Published 1 hour ago$/);
  assert.match(await merged.locator('#coverage-note').innerText(),/Since this run, 3 of these 51 models have a newer record \(subscription run #99999, published 1 hour ago\): 2 of the 27 blocked, deferred or disabled and 0 of the 6 failed here are valid in it\./);
  assert.equal(await merged.locator('.coverage-item[data-kind="valid"] strong').innerText(),'18','The full-roster section keeps reporting its own run.');
  await merged.screenshot({path:path.join(artifacts,'company-map-desktop.png')});
  // Phone width: no sideways scroll, and the hub and "Needs your call" are readable: inside the screen, with no line cut short.
  await merged.setViewportSize({width:390,height:844});await noClipping(merged);
  const phone=await merged.evaluate(()=>{const inside=node=>{const box=node.getBoundingClientRect();return box.width>0&&box.left>=0&&box.right<=innerWidth;},whole=node=>node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1;
    const hub=[...document.querySelectorAll('.cm-hub,.cm-hub-text,#cm-hub-sub,.cm-hub-meta')],calls=[...document.querySelectorAll('#cm-calls .cm-call strong,#cm-calls .cm-call small,#cm-calls-count,#cm-calls .cm-call-tag')];
    return {hub:hub.length,calls:calls.length,hubInside:hub.every(inside),hubWhole:hub.every(whole),callsInside:calls.every(inside),callsWhole:calls.every(whole),small:Math.min(...[...hub,...calls].map(node=>parseFloat(getComputedStyle(node).fontSize)))};});
  assert.deepEqual({...phone,hub:phone.hub>=4,calls:phone.calls>=4,small:phone.small>=10},{hub:true,calls:true,hubInside:true,hubWhole:true,callsInside:true,callsWhole:true,small:true},`The hub and "Needs your call" must be readable at 390px: ${JSON.stringify(phone)}`);
  await merged.locator('#company-map .cm-hub').scrollIntoViewIfNeeded();await merged.screenshot({path:path.join(artifacts,'company-map-phone.png')});
  await merged.close();
  // When the newer journal cannot be read, the map falls back to the journals it has and names the missing one.
  qualificationResponse={status:503,body:{error:'Synthetic subscription outage'}};
  const fallback=await open();await loaded(fallback,51);await mapReady(fallback);
  assert.match(await fallback.locator('#cm-basis').evaluate(element=>element.textContent),/^18 valid, counted from each model's latest record: all from the full run of [^·]+\.$/);
  assert.equal(await fallback.locator('#cm-gaps').innerText(),'The subscription journal could not be read, so its results are not included. The recovery journal is not published, so its results are not included.','A journal that could not be read is named in visible words, apart from one that is not published.');
  assert.equal(await fallback.locator('#cm-chip-valid').innerText().then(value=>value.toLowerCase()),'18 models valid');
  assert.equal(await mapRow(fallback,'fixture/full-roster-01').getAttribute('data-state'),'ok');
  await fallback.close();

  // Movement. The fixture's completed reviews (every third row) name reviewers that are roster models, so they are replayed
  // between the two departments this fixture fills. A packet is one replayed review; the test counts packets as they are drawn.
  response={status:200,body:fixture};qualificationResponse={status:404,body:{error:'No synthetic subscription journal'}};
  const motion=await open({visibility:true});await loaded(motion);
  await motion.waitForFunction(()=>document.querySelector('#company-map').getAttribute('aria-busy')==='false'&&/^Replaying /.test(document.querySelector('#cm-replay').textContent));
  const completedReviews=fixture.models.filter(row=>row.reviewStatus==='complete'&&fixture.models.some(other=>other.model===row.reviewerModel)).length;
  assert(completedReviews>0&&completedReviews<fixture.models.filter(row=>row.reviewerModel).length,'The fixture must hold both completed reviews and reviewers that were only assigned.');
  assert.match(await motion.locator('#cm-replay').innerText(),new RegExp(`^Replaying the ${completedReviews} completed reviews recorded in roster run #12345 \\(published [^)]+, less than a minute ago\\)\\. Pacing is for display\\.$`),'Only completed reviews are replayed, and the line says it is a replay of a recorded run.');
  assert.equal(await motion.locator('#cm-hub-mode').evaluate(element=>element.textContent),'Recorded');
  assert.equal(await motion.locator('#cm-pause').innerText(),'Pause movement');
  assert.equal(await motion.locator('.cm-replay #cm-pause').count(),1,'The pause button ends the replay line.');
  // rows of the default fixture: running in the record is the half bar, queued the grey stub
  const barShare=id=>mapRow(motion,id).evaluate(row=>[row.dataset.bar,Math.round(100*row.querySelector('.cm-bar i').getBoundingClientRect().width/row.querySelector('.cm-bar').getBoundingClientRect().width)]);
  assert.deepEqual(await barShare('fixture/model-08'),['half',50]);assert.match(await mapRow(motion,'fixture/model-08').getAttribute('title'),/model-08: running in record/);
  assert.deepEqual(await barShare('fixture/model-15'),['none',8]);assert.match(await mapRow(motion,'fixture/model-15').getAttribute('title'),/model-15: blocked/);
  assert.deepEqual(await barShare('fixture/model-36'),['none',8]);assert.match(await mapRow(motion,'fixture/model-36').getAttribute('title'),/model-36: queued/);
  await motion.evaluate(()=>{window.__packets=0;new MutationObserver(list=>{for(const change of list)for(const node of change.addedNodes)if(node.classList?.contains('cm-packet'))window.__packets++;}).observe(document.querySelector('#company-map .cm-wires'),{childList:true,subtree:true});});
  const drawn=()=>motion.evaluate(()=>window.__packets),moving=()=>motion.locator('#company-map .cm-packet').count();
  const during=async milliseconds=>{const before=await drawn();await motion.waitForTimeout(milliseconds);return await drawn()-before;};
  const resumes=async()=>{const before=await drawn();await motion.waitForFunction(count=>window.__packets>count,before,{timeout:8000});};
  // Only the top of the map is on screen: neither the replay line under the departments nor the hub's replay line is visible,
  // and the replay runs all the same. (It used to move only while one of those lines was fully on screen.)
  await motion.setViewportSize({width:1440,height:380});
  await motion.evaluate(()=>scrollTo(0,document.querySelector('.cm-board').getBoundingClientRect().top+scrollY-40));
  const visible=selector=>motion.evaluate(selector=>{const box=document.querySelector(selector).getBoundingClientRect();return box.bottom>0&&box.top<innerHeight;},selector);
  assert.deepEqual([await visible('#cm-replay'),await visible('#cm-ticker'),await visible('#company-map')],[false,false,true],'No caption is on screen; the map is.');
  assert(await during(4500)>=2,'The replay keeps sending packets with no caption on screen.');
  assert.match(await motion.locator('#cm-ticker').evaluate(element=>element.textContent),/^Replay: fixture\/model-\d\d reviewed fixture\/model-\d\d/,'The hub names the recorded review being replayed.');
  await motion.waitForFunction(()=>document.querySelector('#company-map .cm-agent.cm-send'),null,{timeout:30000}); // the author's row is highlighted as its packet leaves
  await motion.waitForFunction(()=>document.querySelector('#company-map .cm-agent.cm-recv')&&document.querySelector('#company-map .cm-dept.cm-flash'),null,{timeout:30000}); // and the reviewer's row and card on arrival
  // Pause stops it at once and keeps it stopped; Resume starts it again.
  await motion.evaluate(()=>document.querySelector('#cm-pause').click());
  assert.equal(await moving(),0,'Pause removes the packets in flight.');
  assert.equal(await during(2800),0,'Nothing moves while paused.');assert.equal(await moving(),0);
  assert.equal(await motion.locator('#cm-pause').evaluate(element=>`${element.textContent}|${element.getAttribute('aria-pressed')}`),'Resume movement|true');
  assert.match(await motion.locator('#cm-replay').evaluate(element=>element.textContent),/^Paused\. Movement replays the \d+ completed reviews recorded in roster run #12345/);
  await motion.evaluate(()=>document.querySelector('#cm-pause').click());await resumes();
  // A hidden tab stops it; a visible one starts it again.
  await motion.evaluate(()=>{window.__fixtureVisibility='hidden';document.dispatchEvent(new Event('visibilitychange'));});
  assert.equal(await moving(),0,'A hidden tab holds no packets.');assert.equal(await during(2800),0,'Nothing moves in a hidden tab.');
  await motion.evaluate(()=>{window.__fixtureVisibility='visible';document.dispatchEvent(new Event('visibilitychange'));});await resumes();
  // Reduced motion stops it, says so, and hides the pause button that would have nothing to pause.
  await motion.emulateMedia({reducedMotion:'reduce'});
  await motion.waitForFunction(()=>/reduced motion/.test(document.querySelector('#cm-replay').textContent));
  assert.equal(await moving(),0,'Reduced motion holds no packets.');assert.equal(await during(2800),0,'Nothing moves under reduced motion.');
  assert.match(await motion.locator('#cm-replay').evaluate(element=>element.textContent),/^Movement is off because this device asks for reduced motion\. It would replay the \d+ completed reviews recorded in roster run #12345/);
  assert.equal(await motion.locator('#cm-pause').isHidden(),true);
  await motion.emulateMedia({reducedMotion:'no-preference'});await resumes();
  // With the map scrolled off screen nothing moves; back on screen it starts again.
  await motion.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
  await motion.waitForFunction(()=>document.querySelector('#company-map').getBoundingClientRect().bottom<0&&!document.querySelector('#company-map .cm-packet'));
  assert.equal(await during(2800),0,'Nothing moves while the map is off screen.');
  await motion.evaluate(()=>scrollTo(0,document.querySelector('.cm-board').getBoundingClientRect().top+scrollY-40));await resumes();
  await motion.close();
  // The map file itself: no network call of any kind, and journal strings only ever enter through textContent. Its two
  // innerHTML writes are fixed markup: the glow filter, and a wire's number and colour from the department table in the file.
  const mapSource=await fs.readFile(path.resolve('company-map.js'),'utf8');
  assert.doesNotMatch(mapSource,/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\s*\(|new Image\b|\.src\s*=(?!=)|navigator\.|\blocation\./,'company-map.js makes no network requests.');
  assert.match(mapSource,/document\.addEventListener\('roof:journals'/,'It consumes the journals event from agents.js.');
  const htmlWrites=mapSource.split('\n').filter(line=>/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(line)).map(line=>line.trim());
  assert.equal(htmlWrites.length,2,`Unexpected HTML writes: ${JSON.stringify(htmlWrites)}`);
  assert(htmlWrites[0].startsWith(`defs.innerHTML = '<filter id="cm-glow"`)&&!htmlWrites[0].includes('${'),'The glow filter is a fixed string.');
  assert(htmlWrites[1]==='node.innerHTML = `<circle r="9" style="stroke:${d.color}"/><text dy="3.2">${d.n}</text>`;','A wire node is written from the department table only.');

  // Ages are whole units rounded down, singular when the value is one, and identical wherever the same record is dated.
  const ninety={...fullRoster,generatedAt:new Date(now-90*60_000).toISOString()};
  const single={...work,generatedAt:new Date(now-61_000).toISOString(),summary:{...work.summary,uniqueModels:1,workItems:1,authorTasks:1,reviewTasks:1,dispatchedTasks:1,validatedTasks:1,independentlyReviewed:1,awaitingIndependentReview:0,failed:0},models:[{model:'free/gpt-6-luna',taskCount:1,validatedTaskCount:1}]};
  response={status:200,body:ninety};qualificationResponse={status:404,body:{error:'No synthetic subscription journal'}};workResponse={status:200,body:single};
  const aged=await open();await loaded(aged,51);await mapReady(aged);
  assert.equal(await aged.locator('#age').innerText(),'Published 1 hour ago','Ninety minutes is one whole hour, not "2 h" and not "1 hours".');
  assert.match(await aged.locator('#cm-hub-source').innerText(),/\(1 hour ago\)/,'The map hub uses the same formatter as the roster panel.');
  assert.match(await aged.locator('#cm-journals').evaluate(element=>element.textContent),/Roster journallatest-status\.json1 hour ago/);
  assert.equal(await aged.locator('#work-age').innerText(),'Published 1 minute ago');
  assert.match(await aged.locator('#cm-journals').evaluate(element=>element.textContent),/Work journallatest-work\.json1 minute ago/);
  assert.match(await aged.locator('#cm-always').innerText(),/Model laboratory[\s\S]*1 minute ago\s*on schedule/i,'The five rows keep their own truthful state.');
  assert.match(await aged.locator('#work-models').evaluate(element=>element.textContent),/1 recorded task · 1 validated output$/);
  assert.match(await aged.locator('#work-models-heading').innerText(),/\(1 unique model\)/);
  assert.match(await aged.locator('#plant-jobs [data-journal="work"] .job-detail').innerText(),/^1 question · 1 validated task output · 1 of 1 question independently reviewed\.$/);
  assert.doesNotMatch(await aged.locator('body').evaluate(element=>element.textContent),/\b1 (minutes|hours|days|tasks|outputs|questions|models|assignments|reviews|reports|records) |\d+ (min|h|d) ago|\d{3,} minutes ago/,'No "1 hours"-style plural and no second age style may remain.');
  await aged.close();

  // Run the real browser timer under a virtual clock. Hidden tabs must not poll;
  // visible polling is bounded to one request a minute, with manual refresh allowed.
  response={status:200,body:fixture};qualificationResponse={status:404,body:{error:'No synthetic subscription journal'}};workResponse={status:404,body:{error:'No synthetic work journal'}};recoveryResponse={status:404,body:{error:'No synthetic recovery journal'}};
  const polling=await open({clock:true});await loaded(polling);
  let before=requests.length,beforeQualification=qualificationRequests.length,beforeWork=workRequests.length,beforeRecovery=recoveryRequests.length;
  await polling.clock.runFor(59_000);assert.equal(requests.length,before);assert.equal(qualificationRequests.length,beforeQualification);assert.equal(workRequests.length,beforeWork);assert.equal(recoveryRequests.length,beforeRecovery);
  const automatic=polling.waitForResponse(STATUS_URL);await polling.clock.runFor(1000);await automatic;
  await polling.waitForFunction(()=>!document.querySelector('#refresh').disabled);
  assert.equal(requests.length,before+1);
  assert.equal(qualificationRequests.length,beforeQualification+1);
  assert.equal(workRequests.length,beforeWork+1);
  assert.equal(recoveryRequests.length,beforeRecovery+1);
  await refresh(polling,response);before=requests.length;beforeQualification=qualificationRequests.length;beforeWork=workRequests.length;beforeRecovery=recoveryRequests.length;
  await polling.evaluate(()=>{window.__fixtureVisibility='hidden';document.dispatchEvent(new Event('visibilitychange'));});
  await polling.clock.runFor(180_000);assert.equal(requests.length,before,'Hidden pages must not poll.');assert.equal(qualificationRequests.length,beforeQualification);assert.equal(workRequests.length,beforeWork);assert.equal(recoveryRequests.length,beforeRecovery);
  const resumed=polling.waitForResponse(STATUS_URL);
  await polling.evaluate(()=>{window.__fixtureVisibility='visible';document.dispatchEvent(new Event('visibilitychange'));});
  await polling.clock.runFor(1);await resumed;
  await polling.waitForFunction(()=>!document.querySelector('#refresh').disabled);
  assert.equal(requests.length,before+1);
  assert.equal(qualificationRequests.length,beforeQualification+1);
  assert.equal(workRequests.length,beforeWork+1);
  assert.equal(recoveryRequests.length,beforeRecovery+1);
  await polling.clock.runFor(59_000);assert.equal(requests.length,before+1,'Visibility changes must not create duplicate polling loops.');
  await polling.close();

  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  assert([...requests,...qualificationRequests,...workRequests,...recoveryRequests].every(request=>request.method==='GET'&&!request.headers.authorization),'Dashboard must only read public status without credentials.');
  await fs.writeFile(path.join(artifacts,'dashboard-check.json'),JSON.stringify({fixture:'Synthetic offline dashboard responses; not live model activity',models:45,fullRosterClarity:{models:51,validContributions:18,recordedComplete:7,needsReview:11,executionFailed:6,blocked:27},subscriptionJournalIndependent:true,subscriptionScopeSizes:[3,23],documentedUnavailableModels:9,unavailableNotCountedAsAssignedOrAttempted:true,legacyTwoModelRecord:true,blockedAndDisabledExplicit:true,inferenceVersusAssignmentCounts:true,fetchFailurePreservesPriorRecord:true,initialFailureDoesNotInventCounts:true,staleSnapshotWarning:true,inertPublicStringsAndProjectOnlyLinks:true,desktopAndMobileInspected:true,visibleOnlyMinutePolling:true,modelInferenceCalls:0,browserErrors:errors},null,2));
  console.log('Chromium:four independent journals, exact3route recovery without replacing23/full/work records, scoped partial/empty failures, provenance, privacy, zerofix claims, responsive layout and visible-only60s polling passed.');
  console.log('Synthetic dashboard screenshots: '+artifacts);
} finally {await browser?.close();await server.close();}
