// Production-controller browser regression with synthetic Maps/Solar transport.
// No customer property, aerial image, Google credential or APINEX inference is used.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {installOfflineMap} from './offline-map.mjs';
import {testServer} from './ui-test-server.mjs';

const output=path.resolve('.devcache/one-button-report');
await fs.mkdir(output,{recursive:true});
const runtime=await testServer(process.argv[2]);
const errors=[],checks=[];
let browser;
function installFixture(){
  google.maps.LatLng.prototype.equals=function(p){return this.lat()===p.lat()&&this.lng()===p.lng();};
  google.maps.geometry.spherical.computeArea=points=>RM.planSqft(points)/RM.SQFT;
  const BaseMap=google.maps.Map;
  google.maps.Map=class extends BaseMap{
    constructor(el,options){super(el);this.center=new google.maps.LatLng(options.center);this.listeners={};el.style.background='#263743';el.innerHTML='<div style="padding:24px;color:white">SYNTHETIC ROOF FIXTURE — no satellite imagery or real property</div>';}
    getCenter(){return this.center;}setCenter(loc){this.center=new google.maps.LatLng(loc);}panTo(loc){this.setCenter(loc);}
    addListener(name,fn){(this.listeners[name]||=[]).push(fn);return{remove:()=>{this.listeners[name]=this.listeners[name].filter(x=>x!==fn);}};}
  };
  window.__fixture={geocodes:0,solar:0,rasters:0,traces:0,pdfs:0,geoMode:'normal',solarMode:'normal',rasterMode:'normal'};
  google.maps.Geocoder=class{async geocode({address,location}){
    const f=window.__fixture;f.geocodes++;
    if(f.geoMode==='failure')throw new Error('Synthetic address could not be found');
    const result={results:[{formatted_address:address||'Synthetic Gable Fixture',types:['street_address'],geometry:{location:new google.maps.LatLng(location||{lat:30.25,lng:-81.6}),location_type:'ROOFTOP'}}]};
    if(f.geoMode==='gate')await new Promise(resolve=>{window.__releaseGeocode=resolve;});return result;
  }};
  state.key='synthetic-not-a-credential';initMap();document.querySelector('#nokey').hidden=true;
  const nativeFetch=window.fetch.bind(window);
  window.fetch=async(input,options)=>{
    const url=new URL(typeof input==='string'?input:input.url,location.href);
    if(url.hostname!=='solar.googleapis.com')return nativeFetch(input,options);
    const f=window.__fixture;f.solar++;
    if(f.solarMode==='gate')await new Promise(resolve=>{window.__releaseSolar=resolve;});
    if(f.solarMode==='failure')return new Response(JSON.stringify({error:{message:'Synthetic Solar unavailable'}}),{status:503,headers:{'Content-Type':'application/json'}});
    const lat=Number(url.searchParams.get('location.latitude')),lng=Number(url.searchParams.get('location.longitude'))+(f.solarMode==='mismatch'?.0005:0),k=RM.scale(lat);
    return new Response(JSON.stringify({name:'buildings/synthetic-gable',center:{latitude:lat,longitude:lng},boundingBox:{sw:{latitude:lat-5/k.ky,longitude:lng-9/k.kx},ne:{latitude:lat+5/k.ky,longitude:lng+9/k.kx}},imageryDate:{year:2025,month:2,day:11},imageryQuality:'MEDIUM',solarPotential:{wholeRoofStats:{areaMeters2:201.24611797498108,groundAreaMeters2:180},roofSegmentStats:[-1,1].map(sign=>({center:{latitude:lat+sign*2.5/k.ky,longitude:lng},pitchDegrees:26.565051177,azimuthDegrees:sign<0?180:0,stats:{areaMeters2:100.62305898749054,groundAreaMeters2:90},boundingBox:{sw:{latitude:lat-5/k.ky,longitude:lng-9/k.kx},ne:{latitude:lat+5/k.ky,longitude:lng+9/k.kx}}}))}}),{headers:{'Content-Type':'application/json'}});
  };
  // Replace the decoded network-raster boundary, retaining registration, actual
  // autoTraceRoof, topology extraction, model mutation and the PDF builder.
  rmLoadLayerSet=async(main)=>{
    const f=window.__fixture;f.rasters++;
    if(f.rasterMode==='gate')await new Promise(resolve=>{window.__releaseRaster=resolve;});
    if(f.rasterMode==='failure')throw new Error('Synthetic height model is unavailable. Trace manually.');
    const w=320,h=240,px=.1,E0=-16,N0=12,k=RM.scale(main.center.latitude),mask=new Uint8Array(w*h),dsm=new Float32Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const e=E0+(x+.5)*px,n=N0-(y+.5)*px,i=y*w+x,inside=Math.abs(e)<=9&&Math.abs(n)<=5;
      mask[i]=inside?1:0;dsm[i]=inside?3+.5*(5-Math.abs(n)):0;
    }
    const toLL=(x,y)=>({lat:main.center.latitude+(N0-y*px)/k.ky,lng:main.center.longitude+(E0+x*px)/k.kx});
    const tif=data=>({data,w,h,rx:px,ry:-px,epsg:4326,toLL,bands:null});
    return{layers:{imageryDate:{year:2025,month:2,day:11},imageryQuality:'MEDIUM'},maskT:tif(mask),dsmT:tif(dsm),rgbT:null};
  };
  rmNewerRecords=async()=>null;
  const trace=autoTraceRoof;autoTraceRoof=async(...args)=>{window.__fixture.traces++;return trace(...args);};
  const build=rpBuild;rpBuild=async(...args)=>{window.__fixture.pdfs++;return build(...args);};
}
async function snapshot(page){return page.evaluate(()=>({workflow:{...rmReportWorkflow},fixture:{...__fixture},facets:state.facets.length,edges:state.edges.length,address:state.address,location:state.location,preview:!document.querySelector('#reportPreview').hidden,report:window.__rmLastReport||null}));}
async function settle(page){await page.waitForFunction(()=>window.rmReportWorkflow&&!window.rmReportWorkflow.busy);return snapshot(page);}
async function pdfEvidence(page,name){
  const record=await page.evaluate(async()=>{const model=rpModel();return{bytes:Array.from(new Uint8Array(await RPT.rec.blob.arrayBuffer())),hash:RPT.rec.hash,pages:RPT.rec.pages,name:RPT.rec.name,imagery:model?.imagery||null,date:model?.date||null};});
  const bytes=Buffer.from(record.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),record.hash);assert(bytes.subarray(0,5).equals(Buffer.from('%PDF-')));
  await fs.writeFile(path.join(output,name+'.pdf'),bytes);
  const loading=getDocument({data:new Uint8Array(bytes),useSystemFonts:true,disableFontFace:true});const doc=await loading.promise;let text='';
  for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i);assert.equal(p.view[2]-p.view[0],612);assert.equal(p.view[3]-p.view[1],792);text+=(await p.getTextContent()).items.map(x=>x.str).join(' ')+'\n';}
  await loading.destroy();await fs.writeFile(path.join(output,name+'.txt'),text);return{...record,bytes:bytes.length,text};
}
async function fit(page){const r=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,button:document.querySelector('#btnGenerateReport').getBoundingClientRect().toJSON(),status:document.querySelector('#reportWorkflowStatus').getBoundingClientRect().toJSON()}));assert(r.scroll<=r.width+1,'Viewport must not scroll horizontally');assert(r.button.left>=0&&r.button.right<=r.width+1,'Primary action must fit viewport');return r;}
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:1440,height:960},acceptDownloads:true});
  await context.addInitScript(installOfflineMap);
  let externalCalls=0,inferenceCalls=0,downloads=0;
  await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===new URL(runtime.baseURL).origin)return route.continue();if(/apinex|\/api\/ai\//i.test(u.href))inferenceCalls++;externalCalls++;return route.abort();});
  async function fresh(){const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));page.on('download',()=>downloads++);await page.goto(runtime.baseURL);await page.waitForFunction(()=>typeof window.rmGenerateRoofReport==='function');await page.evaluate(installFixture);await page.fill('#address','Synthetic Gable Fixture');return page;}
  const success=await fresh();assert.equal(await success.locator('#advancedTools').getAttribute('open'),null);await success.click('#btnGenerateReport');const happy=await settle(success);
  assert(happy.preview&&happy.report?.previewed);assert(happy.facets>=2&&happy.edges>=5);assert.deepEqual([happy.fixture.geocodes,happy.fixture.solar,happy.fixture.traces,happy.fixture.pdfs],[1,1,1,1]);
  const pdf=await pdfEvidence(success,'synthetic-gable');assert(pdf.pages>=3);assert.match(pdf.text,/Synthetic Gable Fixture/i);assert.match(pdf.text,/11 Feb 2025|Feb 11,? 2025|2025-02-11/i);assert(pdf.text.includes(pdf.date));assert.match(pdf.text,/AUTOMATED LIMITED/);assert.doesNotMatch(pdf.text,/Review required|Items for field review|after review/i);assert.match(pdf.text,/3D ROOF OVERVIEW/);assert.match(pdf.text,/Axonometric \/ measured height model/);assert(pdf.text.indexOf('3D ROOF OVERVIEW')<pdf.text.indexOf('Scale 1'));assert.equal(downloads,0);
  checks.push({name:'actual tracer and vector PDF preview',facets:happy.facets,edges:happy.edges,pages:pdf.pages,hash:pdf.hash,imagery:pdf.imagery.date,status:happy.workflow.phase});
  await fit(success);await success.screenshot({path:path.join(output,'preview-desktop.png')});await success.setViewportSize({width:390,height:844});await fit(success);assert.deepEqual(await success.evaluate(()=>['rpPrint','rpSave','rpClose'].filter(id=>{const r=document.getElementById(id).getBoundingClientRect();return r.left<0||r.right>innerWidth+1;})),[]);await success.screenshot({path:path.join(output,'preview-mobile.png')});await success.setViewportSize({width:1440,height:960});await success.click('#rpClose');await success.screenshot({path:path.join(output,'one-button-desktop.png')});await success.setViewportSize({width:390,height:844});await fit(success);await success.screenshot({path:path.join(output,'one-button-mobile.png')});await success.setViewportSize({width:1440,height:960});
  // The automatic limited report withholds unsupported values in the PDF, so
  // Save and Print must not send the user back into the manual review editor.
  await success.evaluate(()=>{showReportPreview(RPT.rec);window.__nativePrints=0;window.__deliveries=0;window.__confirms=0;printReportFrame=()=>{window.__nativePrints++;};deliverFile=async()=>{window.__deliveries++;return false;};window.confirm=()=>{window.__confirms++;return false;};});
  await success.click('#rpSave');await success.click('#rpPrint');assert.equal(downloads,0);assert.deepEqual(await success.evaluate(()=>[__deliveries,__nativePrints,__confirms]),[1,1,0]);checks.push({name:'automatic limited report saves and prints without manual review'});
  await success.evaluate(()=>{reviewGate=undefined;window.confirm=()=>true;window.__nativePrints=0;window.__deliveries=0;});assert.equal(await success.evaluate(()=>rmExportGate()),false);await success.click('#rpSave');await success.click('#rpPrint');assert.equal(downloads,0);assert.deepEqual(await success.evaluate(()=>[__deliveries,__nativePrints]),[0,0]);checks.push({name:'missing review authority fails closed'});await success.close();

  const preserve=await fresh();await preserve.evaluate(()=>{setLocation({lat:30.25,lng:-81.6,precision:'ROOFTOP'},'Synthetic Gable Fixture');const k=RM.scale(30.25),p=[[-4,-3],[4,-3],[4,3],[-4,3]].map(([e,n])=>({lat:30.25+n/k.ky,lng:-81.6+e/k.kx}));addFacet(p,6,'Imported exact geometry',{status:'inferred'});window.__beforeGeometry=JSON.stringify(serialize().facets);});await preserve.click('#btnGenerateReport');const kept=await settle(preserve);assert(kept.preview);assert.deepEqual([kept.fixture.geocodes,kept.fixture.solar,kept.fixture.traces],[0,0,0]);assert.equal(await preserve.evaluate(()=>JSON.stringify(serialize().facets)),await preserve.evaluate(()=>__beforeGeometry));checks.push({name:'existing manual/imported geometry preserved'});await preserve.close();

  const alias=await fresh();await alias.evaluate(()=>{setLocation({lat:30.25,lng:-81.6,precision:'ROOFTOP'},'Synthetic Gable Fixture');const k=RM.scale(30.25),points=[[-4,-3],[4,-3],[4,3],[-4,3]].map(([e,n])=>({lat:30.25+n/k.ky,lng:-81.6+e/k.kx}));addFacet(points,6,'Alias-preserved geometry',{status:'inferred'});window.__aliasGeometry=JSON.stringify(serialize().facets);});await alias.fill('#address','synthetic gable fixture');await alias.click('#btnGenerateReport');const sameProperty=await settle(alias);assert(sameProperty.preview);assert.deepEqual([sameProperty.fixture.geocodes,sameProperty.fixture.solar,sameProperty.fixture.traces],[1,0,0]);assert.equal(await alias.evaluate(()=>JSON.stringify(serialize().facets)),await alias.evaluate(()=>__aliasGeometry));checks.push({name:'resolved address alias preserves same-property geometry'});await alias.close();

  const missing=await fresh();await missing.evaluate(()=>{setLocation({lat:30.25,lng:-81.6,precision:'ROOFTOP'},'Previous building');__fixture.geoMode='failure';});await missing.fill('#address','Address which fails');await missing.click('#btnGenerateReport');const denied=await settle(missing);assert.equal(denied.preview,false);assert.equal(denied.fixture.solar,0);assert.equal(denied.fixture.traces,0);assert.match(denied.workflow.message,/address|find|geocod/i);assert(await missing.locator('#btnGenerateReport').isEnabled());checks.push({name:'failed geocode cannot use previous building'});await missing.close();

  const duplicate=await fresh();await duplicate.evaluate(()=>{__fixture.geoMode='gate';window.__firstReport=rmGenerateRoofReport();window.__secondReport=rmGenerateRoofReport();window.__samePromise=__firstReport===__secondReport;});await duplicate.waitForFunction(()=>typeof __releaseGeocode==='function');assert.equal(await duplicate.evaluate(()=>__samePromise),true);await duplicate.evaluate(()=>document.querySelector('#btnGenerateReport').click());assert.equal(await duplicate.evaluate(()=>__fixture.geocodes),1);await duplicate.evaluate(()=>__releaseGeocode());await settle(duplicate);assert.equal(await duplicate.evaluate(()=>__fixture.solar),1);checks.push({name:'duplicate activation shares one in-flight operation'});await duplicate.close();

  const autocomplete=await fresh();await autocomplete.evaluate(()=>{ac.items=[{text:'Old pending choice',src:'google',pred:{toPlace:()=>({location:new google.maps.LatLng(30.35,-81.7),formattedAddress:'Old pending choice',fetchFields:()=>new Promise(resolve=>{window.__releasePlace=resolve;})})}}];window.__oldPlace=acChoose(0);});await autocomplete.waitForFunction(()=>typeof __releasePlace==='function');await autocomplete.fill('#address','Synthetic Gable Fixture');await autocomplete.click('#btnGenerateReport');const chosen=await settle(autocomplete);assert(chosen.preview);await autocomplete.evaluate(async()=>{__releasePlace();await __oldPlace;});assert.equal(await autocomplete.evaluate(()=>state.address),'Synthetic Gable Fixture');assert.equal(await autocomplete.evaluate(()=>__fixture.geocodes),1);assert.equal(await autocomplete.evaluate(()=>__fixture.traces),1);checks.push({name:'older autocomplete choice cannot replace generated property'});await autocomplete.close();

  const mutation=await fresh();await mutation.evaluate(()=>__fixture.rasterMode='gate');await mutation.click('#btnGenerateReport');await mutation.waitForFunction(()=>typeof __releaseRaster==='function');assert.equal(await mutation.evaluate(()=>document.querySelector('#map').inert),true);await mutation.evaluate(()=>{const k=RM.scale(30.25),points=[[-4,-3],[4,-3],[4,3],[-4,3]].map(([e,n])=>({lat:30.25+n/k.ky,lng:-81.6+e/k.kx}));addFacet(points,6,'Concurrent manual edit',{status:'inferred'});window.__concurrentGeometry=JSON.stringify(serialize().facets);__releaseRaster();});const edited=await settle(mutation);assert.equal(edited.preview,false);assert.equal(edited.facets,1);assert.equal(edited.fixture.pdfs,0);assert.equal(await mutation.evaluate(()=>JSON.stringify(serialize().facets)),await mutation.evaluate(()=>__concurrentGeometry));assert.match(edited.workflow.message,/drawing|edits|kept/i);assert.equal(await mutation.evaluate(()=>document.querySelector('#map').inert),false);checks.push({name:'actual tracer cannot overwrite edits made during raster await'});await mutation.close();

  const timeout=await fresh();await timeout.evaluate(()=>{__fixture.solarMode='gate';window.__realTimeout=window.setTimeout;window.setTimeout=(fn,delay,...args)=>__realTimeout(fn,delay===45000?40:delay,...args);});await timeout.click('#btnGenerateReport');await timeout.waitForFunction(()=>typeof __releaseSolar==='function');const timed=await settle(timeout);assert.equal(timed.preview,false);assert.match(timed.workflow.message,/timed out/i);assert(await timeout.locator('#btnGenerateReport').isEnabled());await timeout.evaluate(async()=>{window.setTimeout=__realTimeout;__releaseSolar();await new Promise(resolve=>setTimeout(resolve,50));});assert.equal(await timeout.evaluate(()=>state.solar),null);assert.equal(await timeout.evaluate(()=>__fixture.traces),0);await timeout.evaluate(()=>__fixture.solarMode='normal');await timeout.click('#btnGenerateReport');assert((await settle(timeout)).preview);checks.push({name:'deadline recovery rejects late Solar completion and permits retry'});await timeout.close();

  const noMap=await fresh();await noMap.evaluate(()=>{map=null;state.key='';});await noMap.click('#btnGenerateReport');const setup=await settle(noMap);assert.equal(setup.preview,false);assert.equal(setup.fixture.solar,0);assert.match(setup.workflow.message,/key|Map setup/i);assert(await noMap.locator('#btnGenerateReport').isEnabled());checks.push({name:'missing map credential exposes setup recovery'});await noMap.close();

  for(const stage of ['geocode','solar','raster']){
    const stale=await fresh();await stale.evaluate(s=>{__fixture[s==='geocode'?'geoMode':s==='solar'?'solarMode':'rasterMode']='gate';},stage);await stale.click('#btnGenerateReport');const release=stage==='geocode'?'__releaseGeocode':stage==='solar'?'__releaseSolar':'__releaseRaster';await stale.waitForFunction(name=>typeof window[name]==='function',release);
    if(stage==='solar')await stale.evaluate(()=>setLocation({lat:30.251,lng:-81.601,precision:'ROOFTOP'},'New selected building'));
    else await stale.fill('#address','Different address during '+stage);
    await stale.evaluate(name=>window[name](),release);const stopped=await settle(stale);assert.equal(stopped.preview,false);assert.equal(stopped.fixture.pdfs,0);assert(await stale.locator('#btnGenerateReport').isEnabled());checks.push({name:'stale '+stage+' operation does not create report'});await stale.close();
  }
  const stalePDF=await fresh();await stalePDF.evaluate(()=>{const build=rpBuild;rpBuild=async(...args)=>{const report=await build(...args);await new Promise(resolve=>{window.__releasePDFBuild=resolve;});return report;};});await stalePDF.click('#btnGenerateReport');await stalePDF.waitForFunction(()=>typeof __releasePDFBuild==='function');await stalePDF.fill('#address','Changed during PDF generation');assert.equal((await settle(stalePDF)).preview,false);await stalePDF.evaluate(async()=>{__releasePDFBuild();await new Promise(resolve=>setTimeout(resolve,50));});assert.equal(await stalePDF.evaluate(()=>document.querySelector('#reportPreview').hidden),true);assert.equal(await stalePDF.evaluate(()=>RPT.url),null);assert.equal(await stalePDF.evaluate(()=>window.__rmLastReport),null);assert.equal(downloads,0);checks.push({name:'late PDF completion cannot publish stale property'});await stalePDF.close();
  const neighbor=await fresh();await neighbor.evaluate(()=>__fixture.solarMode='mismatch');await neighbor.click('#btnGenerateReport');const rejected=await settle(neighbor);assert.equal(rejected.preview,false);assert.equal(rejected.fixture.traces,0);assert.equal(rejected.fixture.pdfs,0);assert.match(rejected.workflow.message,/different|match|intended|selection/i);checks.push({name:'Solar neighbor mismatch never traces or reports'});await neighbor.close();

  const failedTrace=await fresh();await failedTrace.evaluate(()=>__fixture.rasterMode='failure');await failedTrace.click('#btnGenerateReport');const traceFailure=await settle(failedTrace);assert.equal(traceFailure.facets,0);assert(await failedTrace.locator('#btnGenerateReport').isEnabled());assert.match(traceFailure.workflow.message,/automatic|limited|withheld/i);if(traceFailure.preview){const failure=await pdfEvidence(failedTrace,'trace-failure-review');assert.equal(failure.pages,1);assert.match(failure.text,/AUTOMATED LIMITED|Automatic sources exhausted/);assert.match(failure.text,/No manual input is requested|every quantity is withheld/);assert.doesNotMatch(failure.text,/Trace manually|\[object Object\]/i);}checks.push({name:'trace failure produces an automatic no-measurement report',failurePreview:traceFailure.preview});await failedTrace.close();

  const badPDF=await fresh();await badPDF.evaluate(()=>{window.__realBuildPDF=buildReportPDF;buildReportPDF=async()=>{throw new Error('Synthetic PDF builder failure');};});await badPDF.click('#btnGenerateReport');const pdfFailure=await settle(badPDF);assert.equal(pdfFailure.preview,false);assert.match(pdfFailure.workflow.message,/PDF|report|Synthetic/i);assert(await badPDF.locator('#btnGenerateReport').isEnabled());await badPDF.evaluate(()=>{buildReportPDF=__realBuildPDF;});await badPDF.click('#btnGenerateReport');assert((await settle(badPDF)).preview);checks.push({name:'PDF failure reenables action and retry succeeds'});await badPDF.close();
  assert.equal(inferenceCalls,0);assert.equal(downloads,0);assert.deepEqual(errors,[]);
  await fs.writeFile(path.join(output,'results.json'),JSON.stringify({scope:'Synthetic transport and raster only; actual production controller, tracer and vector report. No field accuracy claim.',checks,inferenceCalls,downloads,externalRequestsBlocked:externalCalls,pageErrors:errors},null,2));
  console.log(`One-button report regression passed: ${checks.length} scenarios, actual gable trace/PDF, desktop/mobile evidence, zero inference and downloads.`);
}finally{if(browser)await browser.close();await runtime.close();}
