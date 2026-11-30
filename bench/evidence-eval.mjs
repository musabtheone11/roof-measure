// Is the evidence auditor useful? Run it on real roofs (cached rasters) and on synthetic roofs, and compare the error of
// flagged and unflagged roofs against references.
//   node evidence-eval.mjs --real  [--jobs 3] [--out dir]      trace every email-reference property with cached rasters (no paid calls)
//   node evidence-eval.mjs --score                  join with the references; prints counts and medians only (no addresses)
//   node evidence-eval.mjs --synthetic [--n 400]    synthetic roofs with exact ground truth
// Per-roof results (addresses, claims) stay in bench/private/evidence (git-ignored). The regional "blind" group is reported
// separately and was never used to choose or retune a threshold.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const RM = require('../roofmodel.js');
const EA = require('../evidence-audit.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const BENCH = path.dirname(fileURLToPath(import.meta.url));
const PRIV = path.join(BENCH, 'private'); const OUT = path.resolve(arg('out', path.join(PRIV, 'evidence')));
const has = (k) => process.argv.includes('--' + k);
const KINDS = ['boundary', 'pitch', 'line-type', 'area-in-total', 'manual-value'];
const LTYPES = ['eave', 'rake', 'ridge', 'hip', 'valley'];

// main-structure summary, measured the way bench/reference-run.mjs measures it
function measure(facets, edges) {
  let sloped = 0; const byType = {}; for (const t of LTYPES) byType[t] = 0;
  for (const f of facets) if (!f.excluded) sloped += RM.facetMeasure(f).sloped;
  for (const e of edges) if (LTYPES.includes(e.type)) byType[e.type] += RM.lineMeasure({ type: e.type, path: e.path, factor: e.factor, autoType: e.type }, null, 6).trueFt;
  return { sloped, byType };
}
// the main structure as a job the auditor reads: facets, lines, and the trace summary it uses (reference, canopy, zones)
function mainJob(facets, edges, trace) {
  const sMain = (x) => (x.structure || x.struct || 1) === 1;
  const tr = { ref: trace.ref, obstruction: trace.obstruction ? { trees: trace.obstruction.trees || [] } : null, hiddenZones: (trace.hiddenZones || []).filter(sMain) };
  return { facets: facets.filter(sMain), edges: edges.filter(sMain), trace: tr };
}
function auditJob(job) {
  const r = EA.audit(job);
  return { m: measure(job.facets, job.edges), flags: r.roofFlags, summary: r.summary, flagged: r.flagged };
}
// the blocking geometry gate on main (review.js reviewGeometryGate): any RM.audit error over every structure, as the app runs it
function gateOf(facets, edges) {
  const a = RM.audit(facets.map((f) => ({ name: f.name, path: f.path, excluded: f.excluded, level: f.level || 1, omit: f.omit })), edges.map((e) => ({ type: e.type, path: e.path, omit: e.omit, facets: e.facets })));
  const errors = {}; let sharedMaxM = 0; for (const x of a.issues) if (x.severity === 'error') { errors[x.code] = (errors[x.code] || 0) + 1; if (x.code === 'shared-edge-off-facet') sharedMaxM = Math.max(sharedMaxM, x.distanceM); }
  return { errors, sharedMaxM, blocked: Object.keys(errors).length > 0 };
}

// ---------------------------------------------------------------- real roofs: one worker process per property
if (arg('one')) {
  const { fetchProperty, runApp, ROOT } = await import('./appcore.mjs');
  const slug = arg('one'); const rec = { slug };
  try {
    const p = JSON.parse(fs.readFileSync(path.join(PRIV, 'email', 'properties.json'), 'utf8')).find((q) => q.slug === slug);
    const prop = await fetchProperty(p.address, { slug });
    const run = await runApp(prop, ROOT, { quiet: true });
    const facets = run.facets.map((f) => { const { shape, ...rest } = f; return rest; }), edges = run.edges.map((e) => { const { shape, ...rest } = e; return rest; });
    edges.forEach((e, i) => { e.modelId = 'L' + (i + 1); });
    rec.job = mainJob(facets, edges, run.ctx.state.trace || {}); rec.gate = gateOf(facets, edges);
  } catch (e) { rec.error = String(e && e.message || e).slice(0, 200); }
  fs.writeFileSync(path.join(OUT, slug + '.json'), JSON.stringify(rec)); process.exit(0);
}
if (has('real')) {
  fs.mkdirSync(OUT, { recursive: true });
  const P = JSON.parse(fs.readFileSync(path.join(PRIV, 'email', 'properties.json'), 'utf8'));
  const list = P.filter((p) => p.slug && (p.measure || []).length && fs.existsSync(path.join(PRIV, 'cache', p.slug, 'dsm.tif')) && (has('redo') || !fs.existsSync(path.join(OUT, p.slug + '.json'))));
  const jobs = +arg('jobs', 3); let i = 0, done = 0; const self = fileURLToPath(import.meta.url);
  await Promise.all(Array.from({ length: jobs }, async () => { while (i < list.length) { const p = list[i++];
    await new Promise((res) => { const ch = spawn(process.execPath, [self, '--one', p.slug, '--out', OUT], { stdio: 'ignore', timeout: 600000, env: { ...process.env, Key: process.env.Key || 'cached-only' } }); ch.on('exit', () => { if (++done % 20 === 0) console.log(`${done}/${list.length}`); res(); }); }); } }));
  console.log('traced', done);
}

// ---------------------------------------------------------------- statistics
const med = (v) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
// AUC: the chance that a flagged roof has the larger error than an unflagged one (0.5 = the flag says nothing)
function auc(a, b) { if (!a.length || !b.length) return null; let s = 0; for (const x of a) for (const y of b) s += x > y ? 1 : x === y ? 0.5 : 0; return Math.round(s / (a.length * b.length) * 100) / 100; }
const ERRS = { area: 'areaErr', line: 'lineErr', perimeter: 'perimErr', interior: 'interiorErr' };
function separate(rows, flagOf) {
  const a = rows.filter(flagOf), b = rows.filter((r) => !flagOf(r));
  const vals = (g, k) => g.map((r) => r[k]).filter((v) => v != null);
  const side = (g) => ({ n: g.length, medAreaErrPct: r1(med(vals(g, 'areaErr'))), medLineErrPct: r1(med(vals(g, 'lineErr'))), medPerimeterErrPct: r1(med(vals(g, 'perimErr'))), medInteriorErrPct: r1(med(vals(g, 'interiorErr'))), over10pct: g.filter((r) => r.areaErr > 10).length, within3pct: g.filter((r) => r.areaErr <= 3).length });
  // one-sided permutation p-value of the AUC (2000 shuffles of the flag labels, fixed seed): small = unlikely to be chance
  const perm = (f) => { const all = rows.filter((r) => r[f] != null), na = all.filter(flagOf).length; const obs = auc(vals(a, f), vals(b, f)); if (obs == null) return null; let s = 7, hit = 0; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let t = 0; t < 2000; t++) { const idx = all.map((_, i) => i); for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; } const A = idx.slice(0, na).map((i) => all[i][f]), B = idx.slice(na).map((i) => all[i][f]); if (auc(A, B) >= obs) hit++; }
    return Math.round((hit + 1) / 2001 * 1000) / 1000; };
  return { flagged: side(a), notFlagged: side(b), falseAlarms: a.filter((r) => r.areaErr <= 3).length, auc: Object.fromEntries(Object.entries(ERRS).map(([k, f]) => [k, auc(vals(a, f), vals(b, f))])), p: { area: perm('areaErr'), line: perm('lineErr') } };
}
function table(rows, title) {
  const out = { title, roofs: rows.length, any: separate(rows, (r) => KINDS.some((k) => r.flags[k] && r.flags[k].flagged)), anyShown: separate(rows, (r) => KINDS.some((k) => r.flags[k] && r.flags[k].shownFlagged)) };
  const rate = (sel) => (rows.length ? r1(rows.filter(sel).length / rows.length * 100) : null);
  for (const k of KINDS) out[k] = { flagRate: rate((r) => r.flags[k] && r.flags[k].flagged), shownRate: rate((r) => r.flags[k] && r.flags[k].shownFlagged), ...separate(rows, (r) => r.flags[k] && r.flags[k].flagged) };
  return out;
}
const lineErr = (en, ref, types = LTYPES) => { let num = 0, den = 0; for (const t of types) { if (ref[t] == null) continue; num += Math.abs((en[t] || 0) - ref[t]); den += ref[t]; } return den > 0 ? num / den * 100 : null; };

if (has('score')) {
  const P = JSON.parse(fs.readFileSync(path.join(PRIV, 'email', 'properties.json'), 'utf8'));
  const blind = new Set(JSON.parse(fs.readFileSync(path.join(PRIV, 'regional', 'split-frozen.json'), 'utf8')).blind);
  const rows = []; let errors = 0;
  for (const p of P) {
    const f = path.join(OUT, (p.slug || '-') + '.json'); if (!p.slug || !fs.existsSync(f)) continue;
    const rec = JSON.parse(fs.readFileSync(f, 'utf8')); if (rec.error || !rec.job || !rec.job.facets.length) { errors++; continue; }
    const r = { ...auditJob(rec.job), gate: rec.gate }; if (!(r.m.sloped > 0)) { errors++; continue; }
    const m = p.measure[0]; const refArea = m.mainAreaSqft || m.areaSqft; if (!refArea) continue;
    rows.push({ blind: blind.has(p.slug), areaErr: Math.abs(r.m.sloped - refArea) / refArea * 100, lineErr: m.ft ? lineErr(r.m.byType, m.ft) : null, perimErr: m.ft ? lineErr(r.m.byType, m.ft, ['eave', 'rake']) : null, interiorErr: m.ft ? lineErr(r.m.byType, m.ft, ['ridge', 'hip', 'valley']) : null, flags: r.flags, summary: r.summary, gate: r.gate });
  }
  const claimTotals = {}; for (const r of rows) for (const [k, v] of Object.entries(r.summary || {})) { const t = claimTotals[k] || (claimTotals[k] = { supported: 0, unsupported: 0, contradicted: 0 }); for (const q of Object.keys(t)) t[q] += v[q] || 0; }
  // the 12 cm shared-edge rule on main's blocking gate: how many roofs it blocks and whether they are worse
  const g = rows.filter((r) => r.gate); const onlyShared = (r) => r.gate.blocked && Object.keys(r.gate.errors).every((c) => c === 'shared-edge-off-facet');
  const q = (v, p) => { const s = [...v].sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 100) / 100 : null; };
  const sh = g.filter((r) => r.gate.errors['shared-edge-off-facet']).map((r) => r.gate.sharedMaxM);
  const codes = {}; for (const r of g) for (const c of Object.keys(r.gate.errors)) codes[c] = (codes[c] || 0) + 1;
  const gate = { roofs: g.length, blocked: g.filter((r) => r.gate.blocked).length, blockedOnlyBySharedEdge: g.filter(onlyShared).length, roofsByErrorCode: codes,
    sharedEdgeWorstM: { p25: q(sh, 0.25), median: q(sh, 0.5), p75: q(sh, 0.75), max: q(sh, 1) }, all: separate(g, (r) => r.gate.blocked), sharedEdge: separate(g, (r) => !!r.gate.errors['shared-edge-off-facet']),
    sharedEdgeOver30cm: separate(g, (r) => r.gate.sharedMaxM > 0.3),
    sharedEdgeRoofsAlsoFlaggedByShownAudit: g.filter((r) => r.gate.errors['shared-edge-off-facet'] && KINDS.some((k) => r.flags[k] && r.flags[k].shownFlagged)).length };
  const res = { thresholds: EA.T, notTraced: errors, claimTotals, geometryGate: gate, development: table(rows.filter((r) => !r.blind), 'development (not regional blind)'), blind: table(rows.filter((r) => r.blind), 'regional blind (never tuned on)'), all: table(rows, 'all real roofs') };
  console.log(JSON.stringify(res, null, 1));
  if (arg('save')) fs.writeFileSync(arg('save'), JSON.stringify(res, null, 1));
}

// ---------------------------------------------------------------- synthetic roofs with exact ground truth
if (has('synthetic')) {
  const { summarizeGT, render, rng, randomHouse } = await import('./synth.mjs');
  const { loadEngine, trace } = await import('./engine.mjs');
  const ctx = loadEngine(); const k = RM.scale(30); const LL = (p) => ({ lat: 30 + p.lat / k.ky, lng: -81 + p.lng / k.kx });
  const rows = []; const n = +arg('n', 400), s0 = +arg('seed', 1);
  for (let seed = s0; seed < s0 + n; seed++) {
    const r = rng(seed * 7919 + 13); const wings = randomHouse(r); let gt; try { gt = summarizeGT(wings); } catch (_) { continue; }
    if (gt.minFacet < 0.6 || gt.sloped < 600) continue;
    const sc = render(wings, r); let res; try { res = trace(ctx, sc); } catch (_) { continue; }
    const facets = res.facets.map((f, i) => ({ name: 'F' + (i + 1), path: f.path.map(LL), pitch: f.pitch, slope: f.slope, rms: f.rms, plane: f.plane, status: f.status, inferredSqft: f.inferredSqft, evidenceKind: f.evidenceKind, structure: 1 }));
    const edges = res.edges.map((e, i) => ({ modelId: 'L' + (i + 1), type: e.type, path: e.path.map(LL), factor: e.factor, status: e.status, obscuredFt: e.obscuredFt, paired: e.paired, facets: (e.facets || []).map((j) => 'F' + (j + 1)), structure: 1 }));
    const ob = res.obstruction ? { ...res.obstruction, trees: (res.obstruction.trees || []).map((t) => ({ ...t, path: t.path.map(LL) })) } : null;
    const zones = res.obstruction && res.obstruction.hiddenZones ? res.obstruction.hiddenZones.map((z) => ({ ...z, path: z.path.map(LL), structure: 1 })) : [];
    const a = auditJob(mainJob(facets, edges, { ref: { lat: 30, lng: -81, kx: k.kx, ky: k.ky }, obstruction: ob, hiddenZones: zones }));
    const gtT = {}; for (const t of LTYPES) gtT[t] = gt.byType[t] || 0;
    rows.push({ seed, trees: (sc.meta.clutter || []).some((c) => /tree/.test(c)), areaErr: Math.abs(a.m.sloped - gt.sloped) / gt.sloped * 100, lineErr: lineErr(a.m.byType, gtT), perimErr: lineErr(a.m.byType, gtT, ['eave', 'rake']), interiorErr: lineErr(a.m.byType, gtT, ['ridge', 'hip', 'valley']), flags: a.flags, summary: a.summary });
  }
  const claimTotals = {}; for (const r of rows) for (const [kk, v] of Object.entries(r.summary || {})) { const t = claimTotals[kk] || (claimTotals[kk] = { supported: 0, unsupported: 0, contradicted: 0 }); for (const q of Object.keys(t)) t[q] += v[q] || 0; }
  const res = { thresholds: EA.T, claimTotals, all: table(rows, 'synthetic roofs'), withTrees: table(rows.filter((r) => r.trees), 'synthetic roofs with tree canopy'), noTrees: table(rows.filter((r) => !r.trees), 'synthetic roofs without trees') };
  console.log(JSON.stringify(res, null, 1));
  if (arg('save')) fs.writeFileSync(arg('save'), JSON.stringify(res, null, 1));
}
