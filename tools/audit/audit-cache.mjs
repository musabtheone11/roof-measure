// Local data for the audit viewer (tools/audit/index.html). Makes no network request.
//
//   node tools/audit/audit-cache.mjs prepare --export case-records.json   regenerate synthetic sources into the crop cache
//                                                                         and write the viewer's data file
//   node tools/audit/audit-cache.mjs purge [--max-age-days N]             delete crops older than N days (default and maximum 14)
//   node tools/audit/audit-cache.mjs add-real --case case-… --raster rgb.tif --box x0,y0,x1,y1
//                                                                         crop a local Google Solar RGB raster into the cache
//   node tools/audit/audit-cache.mjs list
//
// Retention. Case records never hold imagery. The crop cache (.devcache/audit/crops, git-ignored) holds at most the
// region of each real source (synthetic sources: the whole generated raster), each crop with its write time, and every crop and the viewer data file that embeds crops is
// deleted once it is older than the limit (14 days, or fewer with --max-age-days / ROOF_AUDIT_CROP_MAX_DAYS). Every
// prepare purges first. Synthetic sources are regenerated from their seed with bench/synth.mjs, never kept elsewhere.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','..');
export const DEFAULT_DIR=path.join(ROOT,'.devcache','audit');
export const MAX_AGE_DAYS=14;
const DAY=86400000,CASE_ID=/^case-[a-f0-9]{24}$/,SHA=/^[a-f0-9]{64}$/,MARGIN=24;
const fail=message=>{throw new Error(message);};
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

/** The retention limit in days: configurable, never above 14. */
export function maxAgeDays(value=process.env.ROOF_AUDIT_CROP_MAX_DAYS){
  if(value===undefined||value===null||value==='')return MAX_AGE_DAYS;
  const days=Number(value);
  if(!Number.isFinite(days)||days<=0||days>MAX_AGE_DAYS)fail(`The crop retention limit must be more than 0 and at most ${MAX_AGE_DAYS} days`);
  return days;
}

// ---------- PNG (RGB, 8 bit) without dependencies
const CRC=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
const crc32=bytes=>{let c=0xffffffff;for(const b of bytes)c=CRC[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
function chunk(type,data){
  const out=Buffer.alloc(12+data.length);out.writeUInt32BE(data.length,0);out.write(type,4,'ascii');data.copy(out,8);
  out.writeUInt32BE(crc32(out.subarray(4,8+data.length)),8+data.length);return out;
}
export function encodePNG(width,height,rgb){
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||rgb.length!==width*height*3)fail('PNG size and pixel data disagree');
  const raw=Buffer.alloc((width*3+1)*height);
  for(let y=0;y<height;y++){raw[y*(width*3+1)]=0;Buffer.from(rgb.buffer,rgb.byteOffset+y*width*3,width*3).copy(raw,y*(width*3+1)+1);}
  const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}

// ---------- the crop cache
const cropsOf=dir=>path.join(dir,'crops');
export function putCrop(dir,{caseId,png,box,offset,kind,sourceSha256,now=Date.now(),days=maxAgeDays()}){
  if(!CASE_ID.test(caseId||'')||!Buffer.isBuffer(png)||!SHA.test(sourceSha256||''))fail('A crop needs a case id, PNG bytes and its source hash');
  fs.mkdirSync(cropsOf(dir),{recursive:true,mode:0o700});
  const meta={caseId,kind,sourceSha256,box,offset,pngSha256:sha256(png),writtenAt:new Date(now).toISOString(),expiresAt:new Date(now+days*DAY).toISOString()};
  fs.writeFileSync(path.join(cropsOf(dir),caseId+'.png'),png,{mode:0o600});
  fs.writeFileSync(path.join(cropsOf(dir),caseId+'.json'),JSON.stringify(meta,null,2)+'\n',{mode:0o600});
  return meta;
}
export function readCrop(dir,caseId,{now=Date.now(),days=maxAgeDays()}={}){
  if(!CASE_ID.test(caseId||''))return null;
  try{
    const meta=JSON.parse(fs.readFileSync(path.join(cropsOf(dir),caseId+'.json'),'utf8')),png=fs.readFileSync(path.join(cropsOf(dir),caseId+'.png'));
    const written=Date.parse(meta.writtenAt);
    if(!Number.isFinite(written)||now-written>days*DAY||sha256(png)!==meta.pngSha256)return null;
    return {...meta,png};
  }catch{return null;}
}
/** Deletes every crop older than the limit (or without readable metadata) and an expired viewer data file. */
export function purge(dir=DEFAULT_DIR,{now=Date.now(),days=maxAgeDays()}={}){
  const deleted=[];let kept=0;
  const remove=file=>{if(!fs.existsSync(file))return;fs.rmSync(file,{force:true});deleted.push(path.relative(dir,file));};
  if(fs.existsSync(cropsOf(dir)))for(const name of fs.readdirSync(cropsOf(dir))){
    const file=path.join(cropsOf(dir),name),[base,ext]=[name.replace(/\.(png|json)$/,''),path.extname(name)];
    if(ext==='.json')continue;
    let written=NaN;try{written=Date.parse(JSON.parse(fs.readFileSync(path.join(cropsOf(dir),base+'.json'),'utf8')).writtenAt);}catch{}
    if(ext!=='.png'||!Number.isFinite(written)||now-written>days*DAY){remove(file);remove(path.join(cropsOf(dir),base+'.json'));}else kept++;
  }
  if(fs.existsSync(cropsOf(dir)))for(const name of fs.readdirSync(cropsOf(dir)))
    if(name.endsWith('.json')&&!fs.existsSync(path.join(cropsOf(dir),name.replace(/\.json$/,'.png'))))remove(path.join(cropsOf(dir),name));
  const data=path.join(dir,'viewer-data.js'),meta=path.join(dir,'viewer-data.meta.json');
  if(fs.existsSync(data)){
    let expires=NaN;try{expires=Date.parse(JSON.parse(fs.readFileSync(meta,'utf8')).expiresAt);}catch{}
    if(!Number.isFinite(expires)||now>expires){remove(data);remove(meta);}
  }
  return {deleted,kept,maxAgeDays:days};
}

// ---------- synthetic sources, regenerated from seed exactly as the lab rendered them
export async function regenerateSynthetic(source){
  const {render,rng}=await import('../../bench/synth.mjs'),f=source.fixture,pitch=f.riseIn12/12;
  const scene=render([{cx:0,cy:0,th:f.rotationDeg*Math.PI/180,L:f.lengthM,W:f.widthM,kind:f.kind,s:pitch,sEnd:pitch,eaveZ:3}],rng(source.seed),f.options);
  const hash=createHash('sha256');
  for(const data of [scene.dsm,scene.mask,...scene.rgb])hash.update(Buffer.from(data.buffer,data.byteOffset,data.byteLength));
  return {scene,rasterSha256:hash.digest('hex')};
}
function cropBox(box,width,height){
  return [Math.max(0,Math.floor(box[0]-MARGIN)),Math.max(0,Math.floor(box[1]-MARGIN)),Math.min(width,Math.ceil(box[2]+MARGIN)),Math.min(height,Math.ceil(box[3]+MARGIN))];
}
function cropPlanes(planes,width,[x0,y0,x1,y1]){
  const w=x1-x0,h=y1-y0,rgb=new Uint8Array(w*h*3);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y0+y)*width+(x0+x),o=(y*w+x)*3;rgb[o]=planes[0][i];rgb[o+1]=planes[1][i];rgb[o+2]=planes[2][i];}
  return {w,h,rgb};
}
export async function syntheticCrop(dir,record,{now=Date.now(),days=maxAgeDays()}={}){
  // A generated raster is small and holds no property, so the whole of it is shown for context around the region.
  const {scene,rasterSha256}=await regenerateSynthetic(record.source),box=[0,0,scene.w,scene.h],{w,h,rgb}=cropPlanes(scene.rgb,scene.w,box);
  const meta=putCrop(dir,{caseId:record.caseId,png:encodePNG(w,h,rgb),box,offset:[box[0],box[1]],kind:'synthetic-regenerated',sourceSha256:rasterSha256,now,days});
  return {...meta,regeneratedMatches:rasterSha256===record.source.rasterSha256};
}
/** A real Google Solar RGB raster that is already on this machine: only the region is kept, for at most the limit. */
export async function addRealCrop(dir,{caseId,rasterPath,box,now=Date.now(),days=maxAgeDays()}){
  if(!CASE_ID.test(caseId||'')||!Array.isArray(box)||box.length!==4||!box.every(Number.isInteger))fail('add-real needs a case id and an integer pixel box');
  const bytes=fs.readFileSync(rasterPath),{fromArrayBuffer}=await import('geotiff');
  const image=await (await fromArrayBuffer(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))).getImage();
  const width=image.getWidth(),height=image.getHeight(),window=cropBox(box,width,height);
  const planes=await image.readRasters({window,samples:[0,1,2]}),w=window[2]-window[0],h=window[3]-window[1],rgb=new Uint8Array(w*h*3);
  for(let i=0;i<w*h;i++)for(let c=0;c<3;c++)rgb[i*3+c]=Math.max(0,Math.min(255,Math.round(planes[c][i])));
  return putCrop(dir,{caseId,png:encodePNG(w,h,rgb),box:window,offset:[window[0],window[1]],kind:'local-cache',sourceSha256:sha256(bytes),now,days});
}

/** Purges, regenerates synthetic crops, and writes viewer-data.js (the export plus unexpired crops as data URIs). */
export async function prepare({exportPath,dir=DEFAULT_DIR,now=Date.now(),days=maxAgeDays()}){
  const exported=JSON.parse(fs.readFileSync(exportPath,'utf8'));
  if(!/^roof-case-record-v1-export$/.test(exported.schema||'')||!Array.isArray(exported.records))fail('Not a case-record export');
  const purged=purge(dir,{now,days}),crops={};
  for(const record of exported.records){
    if(!CASE_ID.test(record.caseId||''))continue;
    let crop=null,regeneratedMatches=null;
    if(record.source?.kind==='synthetic'&&record.region?.box){const made=await syntheticCrop(dir,record,{now,days});regeneratedMatches=made.regeneratedMatches;crop=readCrop(dir,record.caseId,{now,days});}
    else crop=readCrop(dir,record.caseId,{now,days});
    if(crop)crops[record.caseId]={dataURI:'data:image/png;base64,'+crop.png.toString('base64'),offset:crop.offset,box:crop.box,kind:crop.kind,
      sourceSha256:crop.sourceSha256,regeneratedMatches,writtenAt:crop.writtenAt,expiresAt:crop.expiresAt};
  }
  const expiresAt=new Date(Math.min(now+days*DAY,...Object.values(crops).map(c=>Date.parse(c.expiresAt)))).toISOString();
  const data={builtAt:new Date(now).toISOString(),expiresAt,maxAgeDays:days,exportFile:path.basename(exportPath),export:exported,crops};
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  // JSON inside a script: escape "<" so no record text can close the script element.
  fs.writeFileSync(path.join(dir,'viewer-data.js'),'window.AUDIT_DATA='+JSON.stringify(data).replace(/</g,'\\u003c')+';\n',{mode:0o600});
  fs.writeFileSync(path.join(dir,'viewer-data.meta.json'),JSON.stringify({builtAt:data.builtAt,expiresAt},null,2)+'\n',{mode:0o600});
  return {records:exported.records.length,crops:Object.keys(crops).length,purged,expiresAt};
}

async function main(){
  const [command,...rest]=process.argv.slice(2),arg=name=>{const i=rest.indexOf(name);return i<0?null:rest[i+1];};
  const dir=path.resolve(arg('--dir')||DEFAULT_DIR),days=maxAgeDays(arg('--max-age-days')??undefined);
  if(command==='prepare'){
    if(!arg('--export'))fail('prepare needs --export case-records.json');
    const result=await prepare({exportPath:path.resolve(arg('--export')),dir,days});
    console.log(JSON.stringify(result));console.log('Open file://'+path.join(ROOT,'tools','audit','index.html'));
  }else if(command==='purge')console.log(JSON.stringify(purge(dir,{days})));
  else if(command==='add-real')console.log(JSON.stringify(await addRealCrop(dir,{caseId:arg('--case'),rasterPath:path.resolve(arg('--raster')||''),box:String(arg('--box')||'').split(',').map(Number),days}),(k,v)=>k==='png'?undefined:v));
  else if(command==='list'){if(fs.existsSync(cropsOf(dir)))for(const name of fs.readdirSync(cropsOf(dir)).filter(n=>n.endsWith('.json'))){const m=JSON.parse(fs.readFileSync(path.join(cropsOf(dir),name),'utf8'));console.log([m.caseId,m.kind,m.writtenAt,m.expiresAt].join('\t'));}}
  else fail('Commands: prepare --export FILE, purge [--max-age-days N], add-real --case ID --raster FILE --box x0,y0,x1,y1, list');
}
if(process.argv[1]===fileURLToPath(import.meta.url))main().catch(error=>{console.error(error.message);process.exitCode=1;});
