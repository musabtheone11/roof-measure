// Trace cached properties with the app's own engine and write, per property, what the app holds at report time:
// the three registered rasters and the traced facets in raster pixels. Private output; no network when the cache is warm.
//   node bench/accessories-dump.mjs --list <json [{slug,address}]> --out <dir> [--only slug,slug] [--redo]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fetchProperty, runApp, ROOT } from './appcore.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out'); if (!OUT) throw new Error('--out <dir> is required');
const only = arg('only') ? new Set(arg('only').split(',')) : null;
const list = JSON.parse(fs.readFileSync(arg('list'), 'utf8')).filter((p) => !only || only.has(p.slug));
let done = 0, failed = 0;
for (const p of list) {
  const dir = path.join(OUT, p.slug);
  if (!process.argv.includes('--redo') && fs.existsSync(path.join(dir, 'meta.json'))) { done++; continue; }
  try {
    const prop = await fetchProperty(p.address, { slug: p.slug });
    const run = await runApp(prop, ROOT, { quiet: true });
    const c = prop.main.center, ctx = run.ctx;
    const { kx, ky } = vm.runInContext('RM', ctx).scale(c.latitude);
    // the engine's own registered (north-up) grid, so pixels here are the pixels the trace was made on
    const reg = vm.runInContext('rmPrepareTraceLayers', ctx)(prop.maskT, prop.dsmT, prop.rgbT, { lat: c.latitude, lng: c.longitude, kx, ky });
    const { maskT, dsmT, rgbT } = reg; const w = maskT.w, h = maskT.h;
    const o = maskT.toLL(0, 0), ex = maskT.toLL(1, 0), ey = maskT.toLL(0, 1);
    const E0 = (o.lng - c.longitude) * kx, N0 = (o.lat - c.latitude) * ky, sx = (ex.lng - o.lng) * kx, sy = (ey.lat - o.lat) * ky;   // sy < 0
    const toPx = (q) => [((q.lng - c.longitude) * kx - E0) / sx, ((q.lat - c.latitude) * ky - N0) / sy];
    const facets = run.facets.map((f) => ({ name: f.name, struct: f.struct, status: f.status || null, pitch: f.pitch, slope: f.slope ?? null, rms: f.rms ?? null, plane: f.plane || null, poly: f.path.map(toPx) }));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'dsm.f32'), Buffer.from(new Float32Array(dsmT.data).buffer));
    fs.writeFileSync(path.join(dir, 'mask.u8'), Buffer.from(Uint8Array.from(maskT.data, (v) => (v > 0 ? 1 : 0)).buffer));
    if (rgbT) { const b = Buffer.alloc(w * h * 3); for (let i = 0; i < w * h; i++) { b[3 * i] = rgbT.bands[0][i]; b[3 * i + 1] = rgbT.bands[1][i]; b[3 * i + 2] = rgbT.bands[2][i]; } fs.writeFileSync(path.join(dir, 'rgb.u8'), b); }
    const d = prop.layers.imageryDate;
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ slug: p.slug, w, h, pixelM: [sx, -sy], originEN: [E0, N0], hasRgb: !!rgbT, imageryDate: d ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}` : null,
      imageryQuality: prop.layers.imageryQuality || null, facets, structures: [...new Set(run.facets.map((f) => f.struct))].length, hiddenZones: ((run.info && run.info.hiddenZones) || []).length }));
    done++;
  } catch (e) { failed++; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'error.txt'), String(e && e.stack || e).slice(0, 600)); }
}
console.log(`done ${done}, failed ${failed}`);
