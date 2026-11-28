import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const script=fs.readFileSync(new URL('../roofpdf.js',import.meta.url),'utf8');
const DATE={year:2016,month:2,day:11},BUILDING='buildings/selected';
function identity({building=BUILDING,quality='best',recordDate=DATE,...extra}={}){
  return JSON.stringify({version:2,building,recordDate,recordQuality:'HIGH',latitude:.00064,longitude:.00064,radiusMeters:35,quality,pixelSizeMeters:.1,...extra});
}
function raster(value=100){const w=128,h=128;return {w,h,bands:[new Uint8Array(w*h).fill(value),new Uint8Array(w*h).fill(value),new Uint8Array(w*h).fill(value)],toLL:(x,y)=>({lng:x/100000,lat:y/100000})};}
function layer(key=identity(),{date=DATE,quality='HIGH',value=100,sourceIdentity=null}={}){
  return {requestIdentity:key,sourceIdentity,layers:{imageryDate:date,imageryQuality:quality},rgbT:raster(value)};
}
function fixture(){
  const canvases=[],requests=[],warnings=[];
  const context=vm.createContext({console:{...console,warn:(...args)=>warnings.push(args)},Uint8ClampedArray,RM:{FT:1},window:{},state:{key:'test-placeholder',solar:{name:'buildings/current-record-must-not-select-photo'}},
    Image:class{naturalWidth=128;naturalHeight=128;set src(value){this.value=value;queueMicrotask(()=>this.onload());}},
    imageToDataURL:async url=>{requests.push(url);return 'data:image/jpeg;base64,static';},
    document:{createElement:type=>{assert.equal(type,'canvas');const canvas={width:0,height:0,put:null,toDataURL:()=>`data:image/jpeg;base64,canvas-${canvases.indexOf(canvas)}`,
      getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:image=>{canvas.put=image;},drawImage:()=>{},
        getImageData:()=>({data:new Uint8ClampedArray(canvas.width*canvas.height*4)})})};canvases.push(canvas);return canvas;}}});
  vm.runInContext(script,context);
  const tr={buildingName:BUILDING,ref:{lat:.00064,lng:.00064},radius:35,imageryDate:DATE,imageryQuality:'HIGH'};
  const M={kind:'measured',src:null,tr,imagery:{date:'2025-01-02',label:'02 Jan 2025'},box:[42,42,86,86],fr:{ll:([x,y])=>({lng:x/100000,lat:y/100000})}};
  return {context,canvases,requests,warnings,M};
}

test('PDF renders the exact v2 dated RGB cache rather than obsolete name-prefix lookup or newest unrelated image',async()=>{
  const f=fixture(),key=identity();f.M.tr.rasterRequestIdentity=key;
  f.context.window.__layerCache={[key]:layer(key,{value:50}),[identity({building:'buildings/neighbor'})]:layer(identity({building:'buildings/neighbor'}),{value:240})};
  const hero=await f.context.rpHeroAerial(f.M);
  assert.equal(f.requests.length,0,'Matched Solar aerial must not buy or substitute Static Maps.');
  assert.equal(hero.photoDate,'2016-02-11');assert.match(hero.caption,/11 Feb 2016/);assert.doesNotMatch(hero.caption,/2025/);
  assert.equal(f.canvases[0].put.data[0],50,'The actual grayscale pixels come from the selected raster.');
  assert.match(f.context.rpAerialInsetCaption(hero),/11 Feb 2016/);
});
test('record-quality fallback selects actual flight from alternate cache and excludes older best-quality flight',async()=>{
  const f=fixture(),best=identity(),alternate=identity({quality:'MEDIUM'}),newDate={year:2023,month:8,day:12};
  const sourceIdentity=JSON.stringify({imageryDate:newDate,imageryQuality:'MEDIUM',assets:{mask:'mask',dsm:'dsm',rgb:'selected-rgb'}});
  Object.assign(f.M.tr,{imageryDate:newDate,imageryQuality:'MEDIUM',layerChoice:{used:'record'},rasterRequestIdentity:alternate,rasterSourceIdentity:sourceIdentity});
  f.context.window.__layerCache={[best]:layer(best,{value:20})};
  f.context.window.__altCache={[alternate]:layer(alternate,{date:newDate,quality:'MEDIUM',value:150,sourceIdentity})};
  const hero=await f.context.rpHeroAerial(f.M);
  assert.equal(f.requests.length,0);assert.equal(hero.photoDate,'2023-08-12');assert.equal(f.canvases[0].put.data[0],150);
});
test('legacy trace requires one unambiguous v2 building/grid/flight match',async()=>{
  const f=fixture(),key=identity();f.context.window.__layerCache={[key]:layer(key)};
  assert.equal((await f.context.rpHeroAerial(f.M)).photoDate,'2016-02-11');assert.equal(f.requests.length,0);
  const otherKey=identity({recordDate:{year:2020,month:1,day:1}});
  f.context.window.__layerCache[otherKey]=layer(otherKey);
  const ambiguous=await f.context.rpHeroAerial(f.M);assert.equal(ambiguous.photoDate,null);assert.equal(f.requests.length,1);
});
test('unrelated date, quality, request, source, stale cache and legacy prefix cannot inherit the DSM date',async()=>{
  for(const mutate of [
    (f,key)=>{f.context.window.__layerCache[key].layers.imageryDate={year:2015,month:1,day:1};},
    (f,key)=>{f.context.window.__layerCache[key].layers.imageryQuality='LOW';},
    (f,key)=>{f.context.window.__layerCache[key].requestIdentity='other';},
    f=>{f.M.tr.rasterRequestIdentity=identity({radiusMeters:99});},
    f=>{f.M.tr.rasterSourceIdentity='different-source';},
    (f,key)=>{f.context.window.__layerCache[key].sourceIdentity=JSON.stringify({imageryDate:DATE,imageryQuality:'HIGH',assets:{rgb:null}});},
    f=>{f.context.window.__layerCache={[BUILDING+'|35']:layer(BUILDING+'|35')};},
  ]){
    const f=fixture(),key=identity();f.M.tr.rasterRequestIdentity=key;f.context.window.__layerCache={[key]:layer(key)};mutate(f,key);
    const hero=await f.context.rpHeroAerial(f.M);
    assert.equal(f.requests.length,1);assert.equal(hero.photoDate,null);assert.match(hero.caption,/date not published/);assert.doesNotMatch(hero.caption,/current|2016|2025/i);
    const inset=f.context.rpAerialInsetCaption(hero);assert.match(inset,/date not published/);assert.doesNotMatch(inset,/2016|2025/);
  }
});
test('source-document photo date is independent of source measurement date',async()=>{
  const f=fixture();f.M.kind='source';f.M.src={imageryDate:'2016-02-11',aerial:{src:'data:image/jpeg;base64,source'}};
  const undated=await f.context.rpHeroAerial(f.M);assert.equal(undated.photoDate,null);assert.doesNotMatch(f.context.rpAerialInsetCaption(undated),/2016|2025/);
  f.M.src.aerial.imageryDate='2024-05-06';const dated=await f.context.rpHeroAerial(f.M);assert.equal(dated.photoDate,'2024-05-06');assert.match(f.context.rpAerialInsetCaption(dated),/06 May 2024/);
});
test('actual plan inset prints the photo date and never the model imagery date',()=>{
  const f=fixture(),text=[],images=[];
  for(const name of ['rpHeader','rpRect','rpLn','rpLegendDraw','rpNorth','rpBar'])f.context[name]=()=>{};
  f.context.rpSummaryCells=()=>[['Area','100']];f.context.rpWidth=()=>20;f.context.rpLegendItems=()=>[];
  f.context.rpView=()=>({k:1,perIn:72,label:'1 in = 72 ft',P:p=>p});
  f.context.rpPlanDraw=()=>({missed:[],facetMissed:[],labels:[],callouts:[],facets:[]});
  f.context.rpText=(_doc,value,_x,y)=>{text.push(value);return y;};
  const M={...f.M,facets:[],lines:[],zones:[],review:false};
  for(const date of ['2016-02-11',null]){
    text.length=0;const ctx={};f.context.rpSheetPlanFirst({setFont:()=>{},setFontSize:()=>{},getTextWidth:()=>20,addImage:(...args)=>images.push(args)},M,{},
      {src:'data:image/jpeg;base64,inset',w:149,h:136,photoDate:date},1,2,ctx);
    assert.equal(ctx.layout.inset,true);
    const caption=text.find(value=>value.startsWith('Aerial reference'));
    assert.ok(caption);assert.doesNotMatch(caption,/2025/);
    assert.match(caption,date?/11 Feb 2016/:/date not published/);
  }
  assert.equal(images.length,2);
});
test('invalid raster grids and unavailable fallback image never manufacture a dated aerial',async()=>{
  const f=fixture(),key=identity();f.M.tr.rasterRequestIdentity=key;f.context.window.__layerCache={[key]:layer(key)};
  f.context.window.__layerCache[key].rgbT.toLL=()=>({lng:0,lat:0});f.context.imageToDataURL=async()=>null;
  assert.equal(await f.context.rpHeroAerial(f.M),null);
  assert.equal(f.warnings.length,1);
  assert.equal(f.context.rpPhotoDate({year:2024,month:2,day:30}),null);
});
