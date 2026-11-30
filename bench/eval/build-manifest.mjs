// Build the frozen, category-tagged roof test set from inputs only (reference documents + cached rasters).
//   node bench/eval/build-manifest.mjs stats     -> bench/private/eval/raster-stats.json   (cached raster statistics)
//   node bench/eval/build-manifest.mjs freeze    -> bench/private/eval/manifest.json, dev-answers.json, holdout-answers.json,
//                                                   run-list.json (slug+address only), and bench/eval/manifest-summary.json (public)
// The app's traced output is never read here. `freeze` refuses to overwrite an existing manifest unless --refreeze is given.
import fs from 'node:fs';
import path from 'node:path';
import { fetchProperty, BENCH } from '../appcore.mjs';
import * as R from './rules.mjs';

const PRIV = path.join(BENCH, 'private'), OUT = path.join(PRIV, 'eval'), EMAIL = path.join(PRIV, 'email');
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const jsonl = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
fs.mkdirSync(OUT, { recursive: true });

// ---------- case list: email properties with a reference, merged with the regional manifest (same slug, or same Google building)
function loadCases() {
  const P = rd(path.join(EMAIL, 'properties.json')).filter((p) => p.slug && (p.measure.length || p.adjuster.length));
  const REG = rd(path.join(PRIV, 'regional', 'manifest.json')).properties;
  const bySlug = new Map();
  for (const r of REG) bySlug.set(r.slug, { slug: r.slug, address: r.address, zip: null, measure: [], adjuster: [], regional: r });
  for (const p of P) {
    const c = bySlug.get(p.slug) || { slug: p.slug, address: p.address, zip: p.zip, measure: [], adjuster: [], regional: null };
    c.zip = c.zip || p.zip; c.measure.push(...p.measure); c.adjuster.push(...p.adjuster); c.address = c.address || p.address; bySlug.set(p.slug, c);
  }
  // same Google building under two slugs -> one case (keep the regional slug, else the first)
  const byBuilding = new Map();
  for (const c of [...bySlug.values()].sort((a, b) => (!!b.regional - !!a.regional) || (a.slug < b.slug ? -1 : 1))) {
    const bf = path.join(PRIV, 'cache', c.slug, 'building.json'); const name = fs.existsSync(bf) ? rd(bf).name : 'none:' + c.slug;
    const prev = byBuilding.get(name);
    if (prev) { prev.measure.push(...c.measure); prev.adjuster.push(...c.adjuster); prev.mergedSlugs = [...(prev.mergedSlugs || []), c.slug]; prev.zip = prev.zip || c.zip; }
    else byBuilding.set(name, c);
  }
  const cases = [...byBuilding.values()].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  cases.forEach((c, i) => { c.id = 'E' + String(i + 1).padStart(3, '0'); });
  return cases;
}

async function stats() {
  const cases = loadCases(); const out = {};
  for (const c of cases) {
    try {
      const P = await fetchProperty(c.address, { slug: c.slug });   // cached rasters only: no key is set, a cache miss throws
      const { w, h } = P.maskT; if (P.dsmT.w !== w || (P.rgbT && P.rgbT.w !== w)) throw new Error('raster grids differ');
      const o = P.maskT.toLL(0, 0), ex = P.maskT.toLL(1, 0), ey = P.maskT.toLL(0, 1);
      const ax = ex.lng - o.lng, bx = ey.lng - o.lng, ay = ex.lat - o.lat, by = ey.lat - o.lat, det = ax * by - bx * ay;
      const lat = P.main.center.latitude, lng = P.main.center.longitude;
      const centre = [((lng - o.lng) * by - (lat - o.lat) * bx) / det, (ax * (lat - o.lat) - ay * (lng - o.lng)) / det];
      const s = R.rasterStats({ mask: P.maskT.data, dsm: P.dsmT.data, rgb: P.rgbT ? P.rgbT.bands : null, w, h, pxM: Math.abs(P.dsmT.rx), centre });
      const d = P.layers.imageryDate;
      out[c.slug] = { ...s, lat, lng, zip: P.main.postalCode || null, imageryDate: d ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}` : null, imageryQuality: P.layers.imageryQuality || null };
      process.stdout.write('.');
    } catch (e) { out[c.slug] = { error: String(e.message || e).slice(0, 200) }; process.stdout.write('x'); }
  }
  fs.writeFileSync(path.join(OUT, 'raster-stats.json'), JSON.stringify(out));
  console.log(`\n${Object.values(out).filter((x) => !x.error).length}/${cases.length} cases with raster statistics`);
}

// ---------- the reference, fixed in advance: first report on file (largest structure for a multi-structure report)
function references(c, review) {
  const meas = [];
  for (const m of c.measure) if (!meas.some((x) => Math.abs(m.areaSqft - x.areaSqft) < 1.5 && (m.vendor || '').slice(0, 3) === (x.vendor || '').slice(0, 3))) meas.push(m);
  const adj = c.adjuster.filter((a) => a.sketchSf);
  const truth = fs.existsSync(path.join(PRIV, 'truth', c.slug + '.json')) ? rd(path.join(PRIV, 'truth', c.slug + '.json')) : null;
  const m = meas[0] || null, ft = (m && m.ft) || {};
  let flat = m ? m.flatSqft ?? null : null;
  const tm = truth && truth.measurementReport;
  if (m && flat == null && tm && m.src === 'drive') flat = tm.flatAreaSqft ?? (tm.pitchAreas ? Object.entries(tm.pitchAreas).filter(([p]) => +p <= 2).reduce((s, [, a]) => s + a, 0) : null);
  const stat = (d) => R.reviewStatus({ src: d.src, file: d.file, ...review });
  const whole = adj.find((a) => a.scope === 'whole') || null, sketchOnly = adj.find((a) => a.scope === 'sketch-only') || null;
  const ans = {
    measurement: m ? { vendor: m.vendor || null, mainSqft: m.mainAreaSqft || m.areaSqft, allSqft: m.areaSqft, structures: (m.structuresSqft || []).length || 1, pitch: m.pitch ?? null, facets: m.facets ?? null, flatSqft: flat,
      ft: Object.fromEntries(['eave', 'rake', 'ridge', 'hip', 'valley'].map((k) => [k, ft[k] ?? null])), reviewStatus: stat(m) } : null,
    adjusterWhole: whole ? { sketchSqft: whole.sketchSf, ridgeLf: whole.ridgeLf ?? null, hipLf: whole.hipLf ?? null, reviewStatus: stat(whole) } : null,
    adjusterSketchOnly: sketchOnly ? { sketchSqft: sketchOnly.sketchSf, ridgeLf: sketchOnly.ridgeLf ?? null, hipLf: sketchOnly.hipLf ?? null, reviewStatus: stat(sketchOnly) } : null,
    otherReports: meas.slice(1).map((x) => ({ vendor: x.vendor || null, allSqft: x.areaSqft, reviewStatus: stat(x) })),
  };
  const dis = R.referencesDisagree({ reports: meas, sketches: adj.filter((a) => a.scope === 'whole' || a.scope === 'sketch-only').map((a) => a.sketchSf) });
  ans.disagreement = dis;
  const prim = ans.measurement || ans.adjusterWhole || ans.adjusterSketchOnly;
  ans.primaryKind = ans.measurement ? 'measurement' : ans.adjusterWhole ? 'adjuster-whole' : ans.adjusterSketchOnly ? 'adjuster-sketch-only' : 'none';
  ans.reviewStatus = prim ? prim.reviewStatus : 'no reference';
  return ans;
}

function freeze() {
  const MF = path.join(OUT, 'manifest.json');
  if (fs.existsSync(MF) && !process.argv.includes('--refreeze')) { console.error('manifest.json exists and is frozen; pass --refreeze to rebuild (a new manifest hash)'); process.exit(2); }
  const ST = rd(path.join(OUT, 'raster-stats.json'));
  const review = {
    readerFiles: new Set([1, 2, 3, 4].flatMap((k) => jsonl(path.join(EMAIL, `reviewed-${k}.jsonl`)).map((r) => r.file))),
    spotFiles: new Set(rd(path.join(EMAIL, 'verify-findings.json')).map((r) => r.file)),
    handFiles: new Set(),
  };
  const cases = loadCases(), answers = {}, tagInputs = {};
  for (const c of cases) {
    const s = ST[c.slug] || { error: 'no statistics' }; const A = references(c, review); answers[c.id] = A;
    const m = A.measurement, aw = A.adjusterWhole || A.adjusterSketchOnly;
    const refForType = m ? { facets: m.facets, flatSqft: m.flatSqft, areaSqft: m.allSqft, pitch: m.pitch, ridgeFt: m.ft.ridge, hipFt: m.ft.hip, eaveFt: m.ft.eave, rakeFt: m.ft.rake }
      : aw ? { facets: null, flatSqft: null, areaSqft: aw.sketchSqft, pitch: null, ridgeFt: aw.ridgeLf, hipFt: aw.hipLf } : {};
    const T = {
      roofType: R.roofType(refForType),
      pitch: R.pitchBand(m ? m.pitch : null),
      tree: R.treeCover(s.error ? null : s.treeCoverPct),
      shadow: R.shadow(s.error ? null : s.shadowPct),
      detached: R.detached({ refStructures: m ? m.structures : null, others: s.others, mainFootprintSqft: s.mainFootprintSqft }),
      edges: R.difficultEdges({ facets: m ? m.facets : null, refMainSqft: m ? m.mainSqft : aw ? aw.sketchSqft : null, pitch: m ? m.pitch : null, maskFootprintSqft: s.mainFootprintSqft }),
    };
    const im = R.imagery({ date: s.imageryDate, quality: s.imageryQuality }); T.imageryYear = im.year; T.imageryQuality = im.quality;
    // reuse the regional set's frozen tree label where it exists (the computed value is kept beside it)
    if (c.regional && /canopy|tree|clear/.test(c.regional.obstruction || '')) {
      const v = /heavy/.test(c.regional.obstruction) ? 'heavy' : /partial/.test(c.regional.obstruction) ? 'partial' : 'clear';
      T.tree = { value: v, rule: 'regional manifest obstruction label (frozen 2026-11-25)', inputs: { regional: c.regional.obstruction, computed: T.tree.value, treeCoverPct: T.tree.inputs.treeCoverPct } };
    }
    // reference-derived inputs live with the answers; the manifest keeps the rule, the value and a hash of the inputs
    tagInputs[c.id] = {};
    for (const k of ['roofType', 'pitch', 'edges', 'detached']) { tagInputs[c.id][k] = T[k].inputs; T[k] = { value: T[k].value, rule: T[k].rule, inputsSha256: R.sha256(T[k].inputs), inputsIn: 'answers' }; }
    c.tags = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.value])); c.tagDetail = T; c.stats = s;
  }
  // neighbourhood groups and split
  const geo = cases.map((c) => ({ id: c.id, zip: c.zip || (ST[c.slug] || {}).zip, lat: (ST[c.slug] || {}).lat, lng: (ST[c.slug] || {}).lng })).filter((g) => g.lat != null);
  const groupOf = R.neighbourhoodGroups(geo); for (const c of cases) if (!groupOf[c.id]) groupOf[c.id] = c.id;
  for (const c of cases) c.regionalGroup = c.regional ? c.regional.group : null;
  const salt = R.sha256('eval-split-v1|' + cases.length).slice(0, 32);
  const KEYS = ['roofType', 'tree', 'pitch', 'detached', 'edges', 'shadow'];
  const split = R.assignSplit(cases, groupOf, { salt, share: 0.3, categoryKeys: KEYS });
  const holdIds = cases.filter((c) => R.LAB_SPLIT[split[c.id]] === 'holdout').map((c) => c.id).sort();
  const splitHash = R.sha256(salt + '|' + holdIds.join(','));
  const mcases = cases.map((c) => ({ id: c.id, slug: c.slug, mergedSlugs: c.mergedSlugs || [], address: c.address, regionalId: c.regional ? c.regional.id : null, regionalGroup: c.regionalGroup, neighbourhood: groupOf[c.id], split: split[c.id], labSplit: R.LAB_SPLIT[split[c.id]],
    primaryReference: answers[c.id].primaryKind, reviewStatus: answers[c.id].reviewStatus, referencesDisagree: answers[c.id].disagreement.disagree, tags: c.tags, tagDetail: c.tagDetail, rasterError: c.stats.error || null }));
  const body = { schema: 'roof-eval-manifest-v1', rulesVersion: R.RULES_VERSION, frozenAt: new Date().toISOString(), inputs: 'reference documents (email/properties.json, regional/manifest.json, truth/) and cached rasters only; no traced output read',
    split: { rule: 'regional dev/blind/regression kept; others grouped by neighbourhood (same zip and within 700 m), groups touching a regional case inherit its side, the rest stratified to ~30% holdout by ' + KEYS.join(', '), salt, holdoutSha256: splitHash, labMapping: R.LAB_SPLIT },
    cases: mcases };
  const manifestSha256 = R.sha256(body);
  fs.writeFileSync(MF, JSON.stringify({ ...body, manifestSha256 }, null, 1));
  const ansFile = (side) => { const ids = mcases.filter((c) => c.labSplit === side).map((c) => c.id); const a = { schema: 'roof-eval-answers-v1', side, manifestSha256, answers: Object.fromEntries(ids.map((id) => [id, { ...answers[id], tagInputs: tagInputs[id] }])) }; return { ...a, answersSha256: R.sha256(a) }; };
  fs.writeFileSync(path.join(OUT, 'dev-answers.json'), JSON.stringify(ansFile('development'), null, 1));
  fs.writeFileSync(path.join(OUT, 'holdout-answers.json'), JSON.stringify(ansFile('holdout'), null, 1));
  fs.writeFileSync(path.join(OUT, 'run-list.json'), JSON.stringify(mcases.map((c) => ({ slug: c.slug, address: c.address }))));
  // public, address-free summary
  const sum = { schema: 'roof-eval-summary-v1', rulesVersion: R.RULES_VERSION, manifestSha256, holdoutSha256: splitHash, cases: mcases.length, frozenAt: body.frozenAt, labMapping: R.LAB_SPLIT,
    splits: count(mcases, () => 'all'), categories: {}, reviewed: {}, primaryReference: count(mcases, (c) => c.primaryReference), reviewStatus: count(mcases, (c) => c.reviewStatus), referencesDisagree: count(mcases, (c) => (c.referencesDisagree ? 'yes' : 'no')),
    regionalTreeAgreement: (() => { const r = mcases.filter((c) => c.tagDetail.tree.inputs && c.tagDetail.tree.inputs.regional); return { cases: r.length, computedMatchesRegional: r.filter((c) => c.tagDetail.tree.inputs.computed === c.tags.tree).length }; })() };
  for (const k of Object.keys(mcases[0].tags)) { sum.categories[k] = count(mcases, (c) => c.tags[k]); sum.reviewed[k] = count(mcases.filter((c) => /hand|reader|spot/.test(c.reviewStatus)), (c) => c.tags[k]); }
  fs.writeFileSync(path.join(BENCH, 'eval', 'manifest-summary.json'), JSON.stringify(sum, null, 1) + '\n');
  console.log(`froze ${mcases.length} cases, manifest ${manifestSha256.slice(0, 12)}, holdout ${holdIds.length} (${splitHash.slice(0, 12)})`);
  console.log(JSON.stringify(sum.splits), JSON.stringify(sum.regionalTreeAgreement));
}
// counts per split for a key function
function count(cs, key) { const o = {}; for (const c of cs) { const k = key(c); o[k] = o[k] || {}; o[k][c.split] = (o[k][c.split] || 0) + 1; o[k].total = (o[k].total || 0) + 1; } return o; }

const cmd = process.argv[2];
if (cmd === 'stats') await stats(); else if (cmd === 'freeze') freeze(); else { console.error('usage: build-manifest.mjs stats|freeze [--refreeze]'); process.exit(2); }
