// Local audit viewer: crop-cache retention, synthetic regeneration from seed, and a real-browser check that the page
// shows source, region, proposal, disagreement, correction and ids while making no network request.
// Run: node tools/audit/audit-viewer-test.mjs   (CHROMIUM_PATH optional; screenshots in .devcache/audit-viewer/)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {writeArrayBuffer} from 'geotiff';
import {encodePNG,putCrop,readCrop,purge,prepare,addRealCrop,maxAgeDays,MAX_AGE_DAYS} from './audit-cache.mjs';

const HERE=path.dirname(fileURLToPath(import.meta.url)),ROOT=path.resolve(HERE,'..','..'),DAY=86400000;
const SAMPLE=path.join(HERE,'fixtures','sample-case-records.json'),artifacts=path.join(ROOT,'.devcache','audit-viewer');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'roof-audit-'));
fs.mkdirSync(artifacts,{recursive:true});
try {
  // ---------- retention rule: configurable, never more than 14 days, enforced by purge and by readCrop
  assert.equal(maxAgeDays(undefined),14);assert.equal(maxAgeDays('3'),3);assert.equal(MAX_AGE_DAYS,14);
  for(const bad of ['15','0','-1','x'])assert.throws(()=>maxAgeDays(bad),/at most 14 days/);
  const png=encodePNG(2,1,new Uint8Array([255,0,0,0,255,0]));
  assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[2,1]);
  const cache=path.join(temp,'cache'),t0=Date.parse('2026-11-01T00:00:00Z'),id='case-'+'a'.repeat(24),src='b'.repeat(64);
  putCrop(cache,{caseId:id,png,box:[0,0,2,1],offset:[0,0],kind:'local-cache',sourceSha256:src,now:t0});
  fs.writeFileSync(path.join(cache,'crops','stray.png'),png);
  assert.ok(readCrop(cache,id,{now:t0+13*DAY}));assert.equal(readCrop(cache,id,{now:t0+15*DAY}),null,'An expired crop is never shown, even before a purge.');
  let result=purge(cache,{now:t0+13*DAY});assert.equal(result.kept,1);assert.deepEqual(result.deleted,['crops/stray.png'],'A file without crop metadata is deleted.');
  assert.equal(purge(cache,{now:t0+3*DAY,days:3}).kept,1);
  result=purge(cache,{now:t0+15*DAY});assert.deepEqual(result.deleted.sort(),['crops/'+id+'.json','crops/'+id+'.png']);assert.deepEqual(fs.readdirSync(path.join(cache,'crops')),[]);
  putCrop(cache,{caseId:id,png,box:[0,0,2,1],offset:[0,0],kind:'local-cache',sourceSha256:src,now:t0});
  assert.equal(purge(cache,{now:t0+4*DAY,days:3}).deleted.length,2,'A shorter configured limit deletes sooner.');

  // ---------- a copy of the viewer with its data directory, prepared from the synthetic sample plus one real-property row
  const site=path.join(temp,'site'),dir=path.join(site,'.devcache','audit');
  fs.mkdirSync(path.join(site,'tools','audit'),{recursive:true});
  for(const f of ['index.html','viewer.js'])fs.copyFileSync(path.join(HERE,f),path.join(site,'tools','audit',f));
  const sample=JSON.parse(fs.readFileSync(SAMPLE,'utf8')),realId='case-'+'c'.repeat(24);
  sample.records.push({caseId:realId,category:'edge-fit-drift',model:'free/qwen-3.8-max',promptVersion:'organization-v2-compact',
    run:{runId:'4242',attempt:1,workflow:'roof-cloud.yml',sourceRevision:'f'.repeat(40)},cost:{settledUsd:0,reservedUsd:0,unknownUsd:.5,unknownRequests:1,requests:2},outcome:'needs-human'});
  const exportPath=path.join(temp,'case-records.json');fs.writeFileSync(exportPath,JSON.stringify(sample));
  // A stand-in "real" raster: random noise written as a GeoTIFF, no imagery of any property.
  const w=60,h=40,noise=new Uint8Array(w*h*3).map((_,i)=>(i*2654435761>>>24)&255),tif=path.join(temp,'rgb.tif');
  fs.writeFileSync(tif,Buffer.from(writeArrayBuffer(noise,{width:w,height:h})));
  const real=await addRealCrop(dir,{caseId:realId,rasterPath:tif,box:[30,10,40,20]});
  assert.equal(real.sourceSha256,createHash('sha256').update(fs.readFileSync(tif)).digest('hex'));assert.deepEqual(real.box,[6,0,60,40],'Only the region plus a margin is kept.');
  const prepared=await prepare({exportPath,dir});
  assert.equal(prepared.records,4);assert.equal(prepared.crops,4);
  const data=JSON.parse(fs.readFileSync(path.join(dir,'viewer-data.js'),'utf8').replace(/^window\.AUDIT_DATA=/,'').replace(/;\n$/,''));
  for(const r of sample.records.filter(r=>r.source?.kind==='synthetic'))assert.equal(data.crops[r.caseId].regeneratedMatches,true,'The sample regenerates bit-identically from its seed: '+r.caseId);
  assert.equal(data.crops[realId].kind,'local-cache');
  assert.ok(Date.parse(data.expiresAt)<=Date.now()+14*DAY);

  // ---------- the page, opened from disk in a real browser
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
  try {
    const context=await browser.newContext({viewport:{width:1400,height:1000},deviceScaleFactor:1}),requests=[],errors=[];
    context.on('request',request=>requests.push(request.url()));
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const url=pathToFileURL(path.join(site,'tools','audit','index.html')).href;
    await page.goto(url);
    assert.equal(await page.locator('#results tbody tr').count(),4);
    assert.match(await page.locator('#data-status').innerText(),/4 case records/);
    // click from a result to its case
    const edge=sample.records.find(r=>r.category==='edge-fit-drift'&&r.source);
    await page.locator(`#results tbody tr[data-case-id="${edge.caseId}"]`).click();
    await page.waitForFunction(id=>location.hash==='#'+id&&document.querySelector('#case-outcome'),edge.caseId);
    assert.equal(await page.locator('#case figure img').count(),1);
    assert.equal(await page.locator('#case svg polygon[data-kind="region"]').count(),1,'The region is outlined.');
    assert.ok(await page.locator('#case svg [data-kind="expected-edge"]').count()>=1);assert.ok(await page.locator('#case svg [data-kind="traced-edge"]').count()>=1);
    assert.match(await page.locator('#proposal-callout').innerText(),new RegExp(edge.proposal.model.replace(/[/.]/g,'\\$&')),'The proposal is overlaid on the image.');
    const text=await page.locator('#case').innerText();
    for(const expected of [edge.caseId,edge.proposal.renderedPromptSha256,edge.proposal.promptTemplateId,edge.source.rasterSha256,edge.runs[0].runId,edge.review.model,'decision','revise','pass','the raster hash matches the recorded source'])
      assert.ok(text.includes(String(expected)),'Case view shows '+expected);
    assert.match(await page.locator('#disagreement-status').innerText(),/1 field\(s\) differ/);
    const corrected=sample.records.find(r=>r.humanCorrections?.length);
    assert.ok(corrected,'The sample carries one human correction.');
    await page.screenshot({path:path.join(artifacts,'case-edge-fit-drift.png'),fullPage:true});
    await page.locator(`#results tbody tr[data-case-id="${corrected.caseId}"]`).click();
    await page.waitForFunction(id=>location.hash==='#'+id,corrected.caseId);
    const correctedText=await page.locator('#case').innerText();
    assert.ok(correctedText.includes('repository-owner')&&correctedText.includes('outcome: needs-human → closed-as-experiment')&&correctedText.includes(corrected.humanCorrections[0].reason));
    assert.equal(await page.locator('#case-outcome').innerText(),'closed-as-experiment');
    await page.screenshot({path:path.join(artifacts,'case-corrected.png'),fullPage:true});
    // a real-property row shows its seven public fields and an image only from the local crop cache
    await page.goto(url+'#'+realId);await page.waitForSelector('#case-outcome');
    assert.equal(await page.locator('#case figure img').count(),1);assert.match(await page.locator('#crop-note').innerText(),/From the local crop cache/);
    assert.match(await page.locator('#case').innerText(),/public fields only/);
    assert.deepEqual(errors,[]);
    assert.ok(requests.length>0&&requests.every(u=>u.startsWith('file://')),'No network request: '+requests.filter(u=>!u.startsWith('file://')).join(', '));
    await context.close();

    // expired data: the page refuses to show images even if a stale data file is still on disk
    await prepare({exportPath,dir,now:Date.now()-15*DAY});
    const stale=await browser.newPage();await stale.goto(url+'#'+edge.caseId);await stale.waitForSelector('#case-outcome');
    assert.match(await stale.locator('#data-status').innerText(),/EXPIRED/);assert.equal(await stale.locator('#case figure img').count(),0);
    assert.equal(purge(dir).deleted.includes('viewer-data.js'),true,'Purge deletes the expired data file that embeds crops.');
    await stale.close();
  } finally {await browser.close();}
  console.log('audit viewer: retention, regeneration, overlay, correction, real-crop and no-network checks passed; screenshots in .devcache/audit-viewer/');
} finally {fs.rmSync(temp,{recursive:true,force:true});}
