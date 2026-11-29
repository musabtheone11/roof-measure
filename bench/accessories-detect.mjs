// Prototype: which roof accessories can be counted from what the app holds at report time (aerial RGB, height model,
// traced facets, all at 0.1 m per pixel)?  This is a measuring stick, not a product feature: see bench/ACCESSORIES_RESULTS.md.
//
//   node bench/accessories-detect.mjs --dump <dir from accessories-dump.mjs> --out <dir> [--refs <refs.json>] [--seen a,b,c]
//
// Two kinds of evidence, both inside the traced facets only:
//   height  objects standing proud of the facet's fitted plane in the height model (a compact blob >= 0.25 m high)
//   colour  compact patches that differ from the surrounding roof of the same facet in the aerial image
// and size classes where a class is honest at this resolution:
//   chimney         height blob, >= 0.6 m high, 0.25 to 5 m2, isolated
//   raised          any other isolated height blob (turbine, power vent, dish, ... cannot be told apart)
//   off_ridge_vent  colour patch 0.8 to 2.6 m long, 0.2 to 0.75 m wide, lying along the slope's contour, upper part of the slope
//   skylight        colour patch 0.5 to 1.9 m, near square, strongly different, flat in the height model
//   spot            colour patch of 2 to 14 pixels: the only form a pipe jack or an exhaust cap can take at 0.1 m per pixel
// Thresholds come from the physical sizes and from six roofs that were looked at while writing this; they were not
// tuned to the answer key (the score is reported with and without the roofs that were looked at). There were two
// versions: v1 cut patches at the traced facet lines; v2 (this file) does not, ignores shadows and asks a spot to be
// isolated. Both scores are in the results file. There is deliberately no v3.
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULTS = { edgePx: 3, win: 12, minContrast: 14, kSigma: 3, heightMin: 0.25, chimneyMin: 0.6 };

function rasterize(facets, w, h) {
  const label = new Int16Array(w * h).fill(-1);
  facets.forEach((f, id) => {
    const P = f.poly; let y0 = Infinity, y1 = -Infinity; for (const p of P) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, Math.ceil(y1)); y++) {
      const yc = y + 0.5, xs = [];
      for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if ((a[1] <= yc) !== (b[1] <= yc)) xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(w - 1, Math.floor(xs[k + 1] - 0.5)); x++) label[y * w + x] = id;
    }
  });
  return label;
}
// chamfer distance (pixels) to the nearest pixel where `isEdge` holds
function distance(w, h, isEdge) {
  const d = new Float32Array(w * h).fill(1e6);
  for (let i = 0; i < w * h; i++) if (isEdge(i)) d[i] = 0;
  const pass = (x0, x1, dx, y0, y1, dy) => { for (let y = y0; y !== y1; y += dy) for (let x = x0; x !== x1; x += dx) { const i = y * w + x; let v = d[i];
    const px = x - dx, py = y - dy;
    if (px >= 0 && px < w) v = Math.min(v, d[y * w + px] + 1);
    if (py >= 0 && py < h) { v = Math.min(v, d[py * w + x] + 1); if (px >= 0 && px < w) v = Math.min(v, d[py * w + px] + 1.414); const qx = x + dx; if (qx >= 0 && qx < w) v = Math.min(v, d[py * w + qx] + 1.414); }
    d[i] = v; } };
  pass(0, w, 1, 0, h, 1); pass(w - 1, -1, -1, h - 1, -1, -1);
  return d;
}
const median = (a) => { if (!a.length) return 0; const s = Float64Array.from(a).sort(); return s[s.length >> 1]; };
const madSigma = (a, m) => 1.4826 * median(a.map((v) => Math.abs(v - m)));

function components(w, h, on, sameGroup) {
  const id = new Int32Array(w * h).fill(-1), out = [], stack = [];
  for (let s = 0; s < w * h; s++) {
    if (!on[s] || id[s] >= 0) continue;
    const px = []; id[s] = out.length; stack.push(s);
    while (stack.length) { const i = stack.pop(); px.push(i); const x = i % w, y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const j = ny * w + nx;
        if (on[j] && id[j] < 0 && sameGroup(i, j)) { id[j] = out.length; stack.push(j); } } }
    out.push(px);
  }
  return out;
}
function shape(px, w, m) {
  let sx = 0, sy = 0; for (const i of px) { sx += i % w; sy += Math.floor(i / w); }
  const n = px.length, cx = sx / n, cy = sy / n; let xx = 0, yy = 0, xy = 0;
  for (const i of px) { const dx = i % w - cx, dy = Math.floor(i / w) - cy; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
  xx = xx / n + 1 / 12; yy = yy / n + 1 / 12; xy /= n;
  const tr = xx + yy, det = xx * yy - xy * xy, s = Math.sqrt(Math.max(0, tr * tr / 4 - det)), l1 = tr / 2 + s, l2 = Math.max(1 / 12, tr / 2 - s);
  const len = Math.sqrt(12 * l1) * m, wid = Math.sqrt(12 * l2) * m;
  return { n, cx: cx + 0.5, cy: cy + 0.5, lenM: len, widM: wid, angle: 0.5 * Math.atan2(2 * xy, xx - yy), areaM2: n * m * m, fill: Math.min(1, n * m * m / (len * wid)) };
}

// input: { w, h, pixelM: [sx, sy], originEN: [E0, N0], dsm: Float32Array, rgb: [R, G, B] | null, facets: [{ poly: [[x, y]...], plane: [a, b, c] | null }] }
export function detectAccessories(input, opt = {}) {
  const o = { ...DEFAULTS, ...opt }; const { w, h, dsm, rgb, facets } = input; const m = input.pixelM[0], [E0, N0] = input.originEN;
  const label = rasterize(facets, w, h);
  const nb = (i, f) => { const x = i % w, y = (i - x) / w; return (x > 0 && f(i - 1)) || (x < w - 1 && f(i + 1)) || (y > 0 && f(i - w)) || (y < h - 1 && f(i + w)); };
  const edgeDist = distance(w, h, (i) => label[i] < 0 || nb(i, (j) => label[j] !== label[i]));      // to any facet boundary
  const outerDist = distance(w, h, (i) => label[i] < 0);                                            // to the roof outline
  const by = facets.map(() => []); for (let i = 0; i < w * h; i++) if (label[i] >= 0) by[label[i]].push(i);
  const res = new Float32Array(w * h).fill(NaN), dif = new Float32Array(w * h).fill(NaN), pz = new Float32Array(w * h);
  const fs_ = facets.map((f, id) => {
    const px = by[id], inner = px.filter((i) => edgeDist[i] >= o.edgePx); const st = { n: px.length, inner: inner.length, sigmaH: null, T: null, zMin: 0, zMax: 0 };
    if (px.length < 50) return st;
    if (f.plane) {
      const [a, b, c] = f.plane; let lo = Infinity, hi = -Infinity;
      for (const i of px) { const x = i % w, y = (i - x) / w; pz[i] = a * (E0 + (x + 0.5) * m) + b * (N0 - (y + 0.5) * input.pixelM[1]) + c; res[i] = dsm[i] - pz[i]; lo = Math.min(lo, pz[i]); hi = Math.max(hi, pz[i]); }
      const base = inner.length ? inner : px, med = median(base.map((i) => res[i]).filter(Number.isFinite));
      for (const i of px) res[i] -= med;
      st.sigmaH = madSigma(base.map((i) => res[i]).filter(Number.isFinite), 0); st.zMin = lo; st.zMax = hi;
    }
    if (rgb) {
      // background brightness: mean of the same facet in a (2 win + 1) window, with outliers left out on the second pass
      let x0 = w, x1 = 0, y0 = h, y1 = 0; for (const i of px) { const x = i % w, y = (i - x) / w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const bw = x1 - x0 + 2, bh = y1 - y0 + 2, L = (i) => 0.299 * rgb[0][i] + 0.587 * rgb[1][i] + 0.114 * rgb[2][i];
      let keep = null, bg = new Float32Array(px.length);
      for (let passNo = 0; passNo < 2; passNo++) {
        const S = new Float64Array(bw * bh), C = new Float64Array(bw * bh);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * w + x, k = (y - y0 + 1) * bw + (x - x0 + 1); const use = label[i] === id && (!keep || keep[i]);
          S[k] = (use ? L(i) : 0) + S[k - 1] + S[k - bw] - S[k - bw - 1]; C[k] = (use ? 1 : 0) + C[k - 1] + C[k - bw] - C[k - bw - 1]; }
        px.forEach((i, q) => { const x = i % w, y = (i - x) / w; const ax = Math.max(x0, x - o.win) - x0, bx = Math.min(x1, x + o.win) - x0 + 1, ay = Math.max(y0, y - o.win) - y0, by_ = Math.min(y1, y + o.win) - y0 + 1;
          const c = C[by_ * bw + bx] - C[ay * bw + bx] - C[by_ * bw + ax] + C[ay * bw + ax], s = S[by_ * bw + bx] - S[ay * bw + bx] - S[by_ * bw + ax] + S[ay * bw + ax]; bg[q] = c > 8 ? s / c : NaN; });
        if (passNo === 0) { const d0 = px.map((i, q) => L(i) - bg[q]).filter(Number.isFinite), sg = Math.max(4, madSigma(d0, median(d0))); keep = new Uint8Array(w * h); px.forEach((i, q) => { if (Math.abs(L(i) - bg[q]) <= 2.5 * sg) keep[i] = 1; }); }
      }
      px.forEach((i, q) => { dif[i] = L(i) - bg[q]; });
      const d1 = (inner.length ? inner : px).map((i) => dif[i]).filter(Number.isFinite);
      st.sigmaC = madSigma(d1, median(d1)); st.T = Math.max(o.minContrast, o.kSigma * st.sigmaC);
    }
    return st;
  });
  const objects = [];
  // ---- height: isolated blobs proud of the plane
  const high = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) if (label[i] >= 0 && outerDist[i] >= 2 && res[i] >= o.heightMin) high[i] = 1;
  for (const px of components(w, h, high, () => true)) {
    const s = shape(px, w, m); if (s.areaM2 < 0.12 || s.areaM2 > 5) continue;
    let x0 = w, x1 = 0, y0 = h, y1 = 0, peak = 0; for (const i of px) { const x = i % w, y = (i - x) / w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); peak = Math.max(peak, res[i]); }
    const ring = []; for (let y = Math.max(0, y0 - 4); y <= Math.min(h - 1, y1 + 4); y++) for (let x = Math.max(0, x0 - 4); x <= Math.min(w - 1, x1 + 4); x++) { const i = y * w + x; if (!high[i] && label[i] >= 0 && Number.isFinite(res[i])) ring.push(res[i]); }
    const boxFill = px.length / ((x1 - x0 + 1) * (y1 - y0 + 1)); const ringMed = median(ring), onRoof = ring.length / Math.max(1, (x1 - x0 + 9) * (y1 - y0 + 9) - px.length);
    if (boxFill < 0.45 || ring.length < 12 || ringMed > 0.12 || onRoof < 0.5 || s.lenM / s.widM > 3) continue;
    objects.push({ kind: peak >= o.chimneyMin && s.areaM2 >= 0.25 ? 'chimney' : 'raised', evidence: 'height', x: s.cx, y: s.cy, lenM: s.lenM, widM: s.widM, areaM2: s.areaM2, heightM: peak, facet: label[px[0]] });
  }
  // ---- colour: compact patches unlike the roof around them
  if (rgb) {
    // The aerial image is not a true orthophoto: roof features sit up to about a metre from the traced facet lines.
    // So patches are not cut at facet lines (v1 did, and lost vents that straddle a traced ridge); only the roof outline bounds them.
    const diff = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) { const f = label[i]; if (f >= 0 && fs_[f].T != null && outerDist[i] >= o.edgePx && Math.abs(dif[i]) >= fs_[f].T) diff[i] = 1; }
    const comps = components(w, h, diff, () => true);
    // large dark patches are shadows (trees, upper storeys): nothing is read in or next to them
    const shade = new Uint8Array(w * h);
    for (const px of comps) { if (px.length * m * m < 3) continue; let neg = 0; for (const i of px) if (dif[i] < 0) neg++; if (neg > 0.7 * px.length) for (const i of px) shade[i] = 1; }
    const shadeDist = distance(w, h, (i) => shade[i] === 1);
    for (const px of comps) {
      if (px.length < 3 || px.length > 600) continue;
      { const c = px[px.length >> 1]; if (shadeDist[c] < 5) continue; }
      const f = label[px[0]], F = facets[f], st = fs_[f], s = shape(px, w, m);
      let sum = 0, peak = 0, minEdge = 1e9, rH = []; for (const i of px) { sum += Math.abs(dif[i]); peak = Math.max(peak, Math.abs(dif[i])); minEdge = Math.min(minEdge, edgeDist[i]); if (Number.isFinite(res[i])) rH.push(res[i]); }
      const mean = sum / px.length, hgt = rH.length ? Float64Array.from(rH).sort()[Math.floor(rH.length * 0.9)] : 0;
      const ci = Math.round(s.cy - 0.5) * w + Math.round(s.cx - 0.5), up = st.zMax > st.zMin + 0.3 ? (pz[ci] - st.zMin) / (st.zMax - st.zMin) : null;
      let along = null;   // angle between the patch's long axis and the slope's contour line
      if (F.plane && Math.hypot(F.plane[0], F.plane[1]) > 0.1) { const contour = Math.atan2(F.plane[0], F.plane[1]); let d = Math.abs(s.angle - contour) % Math.PI; if (d > Math.PI / 2) d = Math.PI - d; along = d * 180 / Math.PI; }
      const rec = { evidence: 'colour', x: s.cx, y: s.cy, lenM: s.lenM, widM: s.widM, areaM2: s.areaM2, fill: s.fill, contrast: mean, heightM: hgt, facet: f, up, along };
      const ratio = s.lenM / s.widM;
      // how much of a 3-pixel ring around the patch also differs from the roof (a stain, a shadow edge or a ridge line runs on)
      let ringOn = 0, ringAll = 0; { const x0 = Math.floor(s.cx - s.lenM / m / 2 - 3), x1 = Math.ceil(s.cx + s.lenM / m / 2 + 3), y0 = Math.floor(s.cy - s.lenM / m / 2 - 3), y1 = Math.ceil(s.cy + s.lenM / m / 2 + 3); const mine = new Set(px);
        for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) { const i = y * w + x; if (mine.has(i)) continue; ringAll++; if (diff[i]) ringOn++; } }
      const lonely = ringAll > 0 && ringOn / ringAll < 0.08; rec.lonely = lonely;
      if (px.length <= 16 && s.lenM <= 0.65 && peak >= Math.max(st.T, 30) && lonely && minEdge >= 2) rec.kind = 'spot';
      else if (s.lenM >= 0.8 && s.lenM <= 2.6 && s.widM >= 0.2 && s.widM <= 0.9 && ratio >= 1.6 && s.fill >= 0.55 && along != null && along <= 30 && up != null && up >= 0.25) rec.kind = 'off_ridge_vent';
      else if (s.lenM >= 0.55 && s.lenM <= 1.9 && s.widM >= 0.45 && ratio < 1.6 && s.areaM2 >= 0.3 && s.areaM2 <= 2.2 && s.fill >= 0.7 && mean >= 30 && hgt < 0.35 && outerDist[ci] >= 6) rec.kind = 'skylight';
      else rec.kind = 'unclassified';
      // a colour patch on top of a height blob is that object, not a second one
      if (objects.some((q) => q.evidence === 'height' && Math.hypot(q.x - rec.x, q.y - rec.y) * m <= Math.max(0.6, q.lenM / 2))) continue;
      objects.push(rec);
    }
  }
  const counts = {}; for (const q of objects) counts[q.kind] = (counts[q.kind] || 0) + 1;
  return { counts, objects, facets: fs_ };
}

// ------------------------------------------------------------------------------------------------ bench runner
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
if (import.meta.url === 'file://' + process.argv[1] && arg('dump')) {
  const DUMP = arg('dump'), OUT = arg('out'); fs.mkdirSync(OUT, { recursive: true });
  const seen = new Set((arg('seen') || '').split(',').filter(Boolean));
  const rows = [];
  for (const slug of fs.readdirSync(DUMP).sort()) {
    const mp = path.join(DUMP, slug, 'meta.json'); if (!fs.existsSync(mp)) continue;
    const meta = JSON.parse(fs.readFileSync(mp, 'utf8')); const n = meta.w * meta.h;
    const rd = (f, T) => { const b = fs.readFileSync(path.join(DUMP, slug, f)); return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT); };
    const dsm = rd('dsm.f32', Float32Array); let rgb = null;
    if (meta.hasRgb) { const b = rd('rgb.u8', Uint8Array); rgb = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)]; for (let i = 0; i < n; i++) { rgb[0][i] = b[3 * i]; rgb[1][i] = b[3 * i + 1]; rgb[2][i] = b[3 * i + 2]; } }
    const det = detectAccessories({ w: meta.w, h: meta.h, pixelM: meta.pixelM, originEN: meta.originEN, dsm, rgb, facets: meta.facets });
    fs.writeFileSync(path.join(OUT, slug + '.json'), JSON.stringify({ slug, imageryDate: meta.imageryDate, imageryQuality: meta.imageryQuality, counts: det.counts, objects: det.objects }));
    rows.push({ slug, year: meta.imageryDate ? +meta.imageryDate.slice(0, 4) : null, quality: meta.imageryQuality, counts: det.counts, seen: seen.has(slug) });
  }
  console.log(`detected on ${rows.length} roofs`);
  if (arg('refs')) {
    const refs = Object.fromEntries(JSON.parse(fs.readFileSync(arg('refs'), 'utf8')).properties.filter((p) => p.reference).map((p) => [p.slug, p.reference]));
    const R = rows.filter((r) => refs[r.slug]); const sum = (o, ks) => { let any = false, t = 0; for (const k of ks) if (o[k] != null) { any = true; t += o[k]; } return any ? t : null; };
    // what the detector reports, and the estimate categories it stands for
    const PAIRS = [['off_ridge_vent', ['off_ridge_vent']], ['skylight', ['skylight']], ['chimney', ['chimney']],
      ['raised', ['turbine', 'power_vent', 'satellite_dish']], ['spot', ['pipe_jack', 'exhaust_cap', 'turtle_vent']], ['spot', ['pipe_jack']]];
    const groups = [['all', () => true], ['not looked at while designing', (r) => !r.seen], ['imagery 2012-2016', (r) => r.year <= 2016], ['imagery 2019-2022', (r) => r.year >= 2017 && r.year <= 2022], ['imagery 2023-2024', (r) => r.year >= 2023], ['HIGH quality', (r) => r.quality === 'HIGH'], ['MEDIUM quality', (r) => r.quality === 'MEDIUM']];
    const table = [];
    for (const [gname, g] of groups) for (const [kind, cats] of PAIRS) {
      const S = R.filter(g); const listed = S.filter((r) => sum(refs[r.slug], cats) != null), not = S.filter((r) => sum(refs[r.slug], cats) == null);
      const err = listed.map((r) => (r.counts[kind] || 0) - sum(refs[r.slug], cats)), ref = listed.map((r) => sum(refs[r.slug], cats));
      const med = median(ref), mae = (a) => (a.length ? a.reduce((s, v) => s + Math.abs(v), 0) / a.length : null);
      table.push({ group: gname, detector: kind, estimate: cats.join('+'), roofs: S.length, listed: listed.length, exact: err.filter((e) => e === 0).length, within1: err.filter((e) => Math.abs(e) <= 1).length,
        mae: mae(err), bias: err.length ? err.reduce((s, v) => s + v, 0) / err.length : null, maeIfAlwaysMedian: mae(ref.map((v) => v - med)), notListed: not.length, foundWhereNotListed: not.filter((r) => (r.counts[kind] || 0) > 0).length });
    }
    fs.writeFileSync(path.join(OUT, '_score.json'), JSON.stringify({ roofs: R.length, table }, null, 1));
    const f = (v) => (v == null ? '  -  ' : v.toFixed(2).padStart(5));
    for (const t of table) console.log(`${t.group.padEnd(30)} ${t.detector.padEnd(15)} vs ${t.estimate.padEnd(34)} listed ${String(t.listed).padStart(2)}/${String(t.roofs).padStart(2)}  exact ${String(t.exact).padStart(2)}  within1 ${String(t.within1).padStart(2)}  MAE ${f(t.mae)}  bias ${f(t.bias)}  (median guess MAE ${f(t.maeIfAlwaysMedian)})  found where not listed ${t.foundWhereNotListed}/${t.notListed}`);
  }
}
