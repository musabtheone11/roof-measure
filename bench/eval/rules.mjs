// Category rules for the frozen roof test set (bench/eval). Pure functions on plain data: no file access, no engine code.
// Every tag is returned as { value, rule, inputs } so the manifest records why a case is in a category.
// Inputs are reference documents (measurement report / adjuster sketch) and the cached Google rasters only, never the
// app's traced output. Thresholds are fixed here and versioned by RULES_VERSION; changing one means a new manifest.
import crypto from 'node:crypto';

export const RULES_VERSION = 'eval-rules-v1';
const SQFT_PER_M2 = 10.7639104;
const r1 = (x) => (x == null || !isFinite(x) ? null : Math.round(x * 10) / 10);

// ---------- reference-derived tags ----------

// Roof type from the fixed reference report: low-slope -> complex -> gable / hip / mixed.
//   low-slope: flat (pitch <= 2/12) area >= 25% of the roof, or predominant pitch <= 2/12
//   complex:   facets >= 15
//   gable / hip / mixed: hip share h = hip / (hip + ridge) in feet; gable h < 0.15, hip h > 0.6, otherwise mixed.
//              Where the report prints no ridge/hip split (GAF QuickMeasure), rake share k = rake / (eave + rake):
//              hip k < 0.1, gable k > 0.35, otherwise mixed
//   unknown:   none of these printed
export function roofType(ref) {
  const inputs = { facets: ref.facets ?? null, flatSqft: ref.flatSqft ?? null, areaSqft: ref.areaSqft ?? null, pitch: ref.pitch ?? null, ridgeFt: ref.ridgeFt ?? null, hipFt: ref.hipFt ?? null, eaveFt: ref.eaveFt ?? null, rakeFt: ref.rakeFt ?? null };
  const flatShare = inputs.flatSqft != null && inputs.areaSqft ? inputs.flatSqft / inputs.areaSqft : null;
  if ((flatShare != null && flatShare >= 0.25) || (inputs.pitch != null && inputs.pitch <= 2))
    return { value: 'low-slope', rule: 'flat share >= 25% or predominant pitch <= 2/12', inputs };
  if (inputs.facets != null && inputs.facets >= 15) return { value: 'complex', rule: 'facets >= 15', inputs };
  const { ridgeFt: rg, hipFt: hp } = inputs;
  if (rg == null && hp == null) {
    const { eaveFt: ev, rakeFt: rk } = inputs;
    if (ev == null || rk == null || !(ev + rk > 0)) return { value: 'unknown', rule: 'no ridge/hip or eave/rake lengths in the reference', inputs };
    const k = rk / (ev + rk); inputs.rakeShare = Math.round(k * 1000) / 1000;
    return { value: k < 0.1 ? 'hip' : k > 0.35 ? 'gable' : 'mixed', rule: 'rake share of eave+rake: hip < 0.1, gable > 0.35, else mixed', inputs };
  }
  const tot = (rg || 0) + (hp || 0);
  if (!(tot > 0)) return { value: 'unknown', rule: 'ridge + hip is zero', inputs };
  const h = (hp || 0) / tot; inputs.hipShare = Math.round(h * 1000) / 1000;
  const value = h < 0.15 ? 'gable' : h > 0.6 ? 'hip' : 'mixed';
  return { value, rule: 'hip share of ridge+hip: gable < 0.15, hip > 0.6, else mixed', inputs };
}

// Pitch band from the reference's predominant pitch (x/12).
export function pitchBand(pitch) {
  if (pitch == null || !isFinite(pitch)) return { value: 'unknown', rule: 'no predominant pitch in the reference', inputs: { pitch: null } };
  return { value: pitch <= 4 ? 'low' : pitch >= 8 ? 'steep' : 'mid', rule: 'low <= 4/12, steep >= 8/12, else mid', inputs: { pitch } };
}

// Difficult edges: many facets, or the building mask and the reference disagree on size.
//   facets >= 15, or |mask plan area x slope factor(reference pitch) / reference main area - 1| > 20%
export function difficultEdges({ facets, refMainSqft, pitch, maskFootprintSqft }) {
  const inputs = { facets: facets ?? null, refMainSqft: refMainSqft ?? null, pitch: pitch ?? null, maskFootprintSqft: r1(maskFootprintSqft) };
  let disagree = null;
  if (refMainSqft && maskFootprintSqft && pitch != null) { disagree = (maskFootprintSqft * Math.sqrt(144 + pitch * pitch) / 12) / refMainSqft - 1; inputs.maskVsReferencePct = r1(disagree * 100); }
  const yes = (facets != null && facets >= 15) || (disagree != null && Math.abs(disagree) > 0.2);
  const known = facets != null || disagree != null;
  return { value: !known ? 'unknown' : yes ? 'difficult' : 'normal', rule: 'facets >= 15, or mask area (sloped by reference pitch) vs reference main area off by > 20%', inputs };
}

// Detached buildings: the reference lists several structures, or the mask shows an outbuilding-sized component
// (150 sq ft .. min(800 sq ft, half the main footprint)) within 30 m. The size cap keeps neighbouring houses out:
// without it nearly every subdivision lot is tagged.
export function detached({ refStructures, others, mainFootprintSqft }) {
  const cap = Math.min(800, (mainFootprintSqft || Infinity) / 2);
  const out = (others || []).filter((o) => o.areaSqft >= 150 && o.areaSqft <= cap && o.gapM <= 30);
  const inputs = { refStructures: refStructures ?? null, outbuildings: out.map((o) => ({ areaSqft: Math.round(o.areaSqft), gapM: r1(o.gapM) })), capSqft: Math.round(cap) };
  const yes = (refStructures || 0) > 1 || out.length > 0;
  return { value: yes ? 'detached' : 'single', rule: 'reference lists > 1 structure, or a mask component 150 sq ft .. min(800, half the main footprint) within 30 m', inputs };
}

// ---------- raster-derived tags ----------
export function treeCover(pct) {
  if (pct == null) return { value: 'unknown', rule: 'no rasters', inputs: { treeCoverPct: null } };
  return { value: pct < 16 ? 'clear' : pct < 34 ? 'partial' : 'heavy', rule: 'tall canopy in the 3 m ring beside the main mask: clear < 16%, partial < 34%, heavy >= 34%', inputs: { treeCoverPct: r1(pct) } };
}
export function shadow(pct) {
  if (pct == null) return { value: 'unknown', rule: 'no rgb raster', inputs: { shadowPct: null } };
  return { value: pct >= 10 ? 'strong' : 'light', rule: 'mask pixels with luminance < 0.45 x mask median: strong >= 10%', inputs: { shadowPct: r1(pct) } };
}
export function imagery({ date, quality }) {
  const y = date ? +String(date).slice(0, 4) : null;
  return {
    year: { value: y == null ? 'unknown' : y <= 2016 ? '2012-2016' : y <= 2020 ? '2017-2020' : '2021+', rule: 'imagery year band', inputs: { date: date || null } },
    quality: { value: quality || 'unknown', rule: 'Google imageryQuality of the traced layer', inputs: { quality: quality || null } },
  };
}

// Statistics of the main building in Google's mask from raw rasters (same grid). mask/dsm/rgb are flat arrays (w*h),
// rgb = [R,G,B] 0..255 or null; centre = [x, y] pixel of Google's building centre; pxM = pixel size in metres.
//   main building: the 4-connected mask component nearest the centre (>= 15 m2)
//   canopy beside: share of the 3 m ring around the main mask that is not building and stands > 2.5 m above ground
//                  (ground = 10th percentile of non-building DSM). Google's mask leaves out the roof under a tree, so the
//                  canopy shows up beside the outline, not on it; this is the tree-cover measure the tags use.
//   canopy on mask: main-mask pixels of vegetation colour (2G - R - B > 25) or > 0.5 m above the roof top (95th
//                  percentile of DSM on the non-vegetation main-mask pixels): kept as a diagnostic, near zero in practice
//   shadow pixel:  luminance (R+G+B)/3 below 0.45 x the median luminance of the main mask
//   others:        every other component >= 6 m2 with its edge-to-edge gap to the main building (<= 30 m searched)
export function rasterStats({ mask, dsm, rgb, w, h, pxM, centre }) {
  const N = w * h, a1 = pxM * pxM, lab = new Int32Array(N).fill(-1), comps = [];
  for (let s = 0; s < N; s++) {
    if (!(mask[s] > 0) || lab[s] >= 0) continue;
    const id = comps.length, st = [s], pix = []; lab[s] = id; let sx = 0, sy = 0;
    while (st.length) { const i = st.pop(); const x = i % w, y = (i - x) / w; sx += x; sy += y; pix.push(i);
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && mask[j] > 0 && lab[j] < 0) { lab[j] = id; st.push(j); } }
    comps.push({ id, pix, cx: sx / pix.length, cy: sy / pix.length });
  }
  let main = null, bd = Infinity;
  for (const k of comps) { if (k.pix.length * a1 < 15) continue; const d = Math.hypot(k.cx - centre[0], k.cy - centre[1]); if (d < bd) { bd = d; main = k; } }
  if (!main) return { mainFootprintSqft: null, treeCoverPct: null, shadowPct: null, others: [] };
  const veg = (i) => rgb && 2 * rgb[1][i] - rgb[0][i] - rgb[2][i] > 25;
  const zs = main.pix.filter((i) => !veg(i) && dsm[i] > -1000).map((i) => dsm[i]).sort((a, b) => a - b);
  const top = zs.length ? zs[Math.min(zs.length - 1, Math.floor(zs.length * 0.95))] : Infinity;
  let canopy = 0, dark = 0; const lum = rgb ? main.pix.map((i) => (rgb[0][i] + rgb[1][i] + rgb[2][i]) / 3).sort((a, b) => a - b) : [];
  const lmed = lum.length ? lum[lum.length >> 1] : 0;
  for (const i of main.pix) { if (veg(i) || (dsm[i] > -1000 && dsm[i] > top + 0.5)) canopy++; if (rgb && (rgb[0][i] + rgb[1][i] + rgb[2][i]) / 3 < 0.45 * lmed) dark++; }
  // gap from the main building (breadth-first, 4-connected, capped at 30 m)
  const dist = new Float32Array(N).fill(Infinity), q = main.pix.slice(); for (const i of q) dist[i] = 0;
  for (let qi = 0; qi < q.length; qi++) { const i = q[qi]; const d = dist[i] + 1; if (d * pxM > 30) continue; const x = i % w, y = (i - x) / w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && dist[j] > d) { dist[j] = d; q.push(j); } }
  const others = comps.filter((k) => k !== main && k.pix.length * a1 >= 6).map((k) => ({ areaSqft: k.pix.length * a1 * SQFT_PER_M2, gapM: Math.min(...k.pix.map((i) => dist[i])) * pxM })).filter((o) => o.gapM <= 30);
  const gnd = []; for (let i = 0; i < N; i += 7) if (!(mask[i] > 0) && dsm[i] > -1000) gnd.push(dsm[i]); gnd.sort((a, b) => a - b);
  const ground = gnd.length ? gnd[Math.floor(gnd.length * 0.1)] : null; let ring = 0, ringTall = 0;
  if (ground != null) for (let i = 0; i < N; i++) if (!(mask[i] > 0) && dist[i] > 0 && dist[i] * pxM <= 3) { ring++; if (dsm[i] > -1000 && dsm[i] - ground > 2.5) ringTall++; }
  return { mainFootprintSqft: main.pix.length * a1 * SQFT_PER_M2, treeCoverPct: ring ? 100 * ringTall / ring : null, onMaskCanopyPct: 100 * canopy / main.pix.length, shadowPct: rgb ? 100 * dark / main.pix.length : null, others };
}

// ---------- reference review status and disagreement ----------
// status of one reference document (best first)
export const REVIEW_ORDER = ['hand-transcribed', 'reader-read', 'script-read + spot-checked', 'script-read'];
export function reviewStatus({ src, file, handFiles, readerFiles, spotFiles }) {
  if (src === 'drive') return 'hand-transcribed';
  if (src === 'email-reviewed' || (file && readerFiles.has(file))) return 'reader-read';
  if (file && handFiles && handFiles.has(file)) return 'hand-transcribed';
  if (file && spotFiles.has(file)) return 'script-read + spot-checked';
  return 'script-read';
}
// references that disagree: adjuster whole/sketch-only sketch vs report > 5%, or two reports (different areas) > 3%
export function referencesDisagree({ reports, sketches }) {
  const why = [];
  const areas = reports.map((m) => m.areaSqft).filter((x) => x > 0);
  for (let i = 0; i < areas.length; i++) for (let j = i + 1; j < areas.length; j++) { const d = Math.abs(areas[i] - areas[j]) / Math.min(areas[i], areas[j]); if (d > 0.03) why.push(`two reports differ by ${(d * 100).toFixed(1)}%`); }
  if (areas.length) for (const s of sketches) { const d = Math.abs(s - areas[0]) / areas[0]; if (d > 0.05) why.push(`adjuster sketch vs first report ${(d * 100).toFixed(1)}%`); }
  return { disagree: why.length > 0, why };
}

// ---------- neighbourhood groups and the split ----------
export function haversineM(a, b) {
  const R = 6371008.8, t = Math.PI / 180, dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
// union-find: same zip and within 700 m -> same group (single linkage). Group id = smallest case id in it.
export function neighbourhoodGroups(cases, maxM = 700) {
  const par = cases.map((_, i) => i); const f = (i) => (par[i] === i ? i : (par[i] = f(par[i])));
  for (let i = 0; i < cases.length; i++) for (let j = i + 1; j < cases.length; j++)
    if (cases[i].zip && cases[i].zip === cases[j].zip && haversineM(cases[i], cases[j]) <= maxM) par[f(i)] = f(j);
  const groups = new Map(); cases.forEach((c, i) => { const r = f(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(c.id); });
  const out = {}; for (const ids of groups.values()) { const g = ids.slice().sort()[0]; for (const id of ids) out[id] = g; }
  return out;
}

// Split for cases not in the regional set. Groups that hold a regional case inherit its side (dev/regression -> dev,
// blind -> holdout): a neighbourhood never straddles the line. The other groups are visited in a salted-hash order
// and a group goes to holdout while that brings some category it touches closer to the holdout share without
// pushing the overall holdout past it. Deterministic for a given salt.
export function assignSplit(cases, groupOf, { salt, share = 0.3, categoryKeys }) {
  const split = {}, byGroup = new Map();
  for (const c of cases) { if (!byGroup.has(groupOf[c.id])) byGroup.set(groupOf[c.id], []); byGroup.get(groupOf[c.id]).push(c); }
  const cats = (c) => categoryKeys.map((k) => k + ':' + c.tags[k]);
  const total = {}, hold = {}; for (const c of cases) for (const k of cats(c)) { total[k] = (total[k] || 0) + 1; hold[k] = hold[k] || 0; }
  let nHold = 0;
  const free = [];
  for (const [g, cs] of byGroup) {
    const reg = cs.filter((c) => c.regionalGroup); const side = reg.some((c) => c.regionalGroup === 'blind') ? 'holdout' : reg.length ? 'dev' : null;
    if (reg.some((c) => c.regionalGroup === 'blind') && reg.some((c) => c.regionalGroup !== 'blind')) throw new Error('regional split straddles a neighbourhood group: ' + g);
    if (side) { for (const c of cs) { split[c.id] = c.regionalGroup ? (c.regionalGroup === 'blind' ? 'blind' : c.regionalGroup) : side; if (side === 'holdout') { nHold++; for (const k of cats(c)) hold[k]++; } } }
    else free.push([g, cs]);
  }
  const h = (g) => crypto.createHash('sha256').update(salt + '\0' + g).digest('hex');
  free.sort((a, b) => (h(a[0]) < h(b[0]) ? -1 : 1));
  const target = Math.round(share * cases.length);
  for (const [, cs] of free) {
    const need = cs.some((c) => cats(c).some((k) => hold[k] < Math.max(1, Math.round(share * total[k]))));
    const go = need && nHold + cs.length <= target + 2;
    for (const c of cs) { split[c.id] = go ? 'holdout' : 'dev'; if (go) { nHold++; for (const k of cats(c)) hold[k]++; } }
  }
  return split;
}
// lab contract (organization/model-fleet.mjs validateDevelopmentContext): only 'development' may reach a model packet
export const LAB_SPLIT = { dev: 'development', regression: 'development', blind: 'holdout', holdout: 'holdout' };

export function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
export const sha256 = (s) => crypto.createHash('sha256').update(typeof s === 'string' ? s : canonical(s)).digest('hex');
