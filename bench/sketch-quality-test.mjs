// Standing design check for the report's roof sketch (synthetic houses with known geometry; no property data).
// "The sketch looks terrible" had four measurable causes: the plan was drawn north up although the building stood at an
// angle to the sheet, the outline wandered a few degrees off the building's two wall directions, it was broken into
// short pieces, and the labels crowded each other. This test traces fixed synthetic houses (every wall of which runs in
// one of two perpendicular directions, at a random angle to north), draws sheet 1 with the report's own code and the
// real PDF library, and holds five numbers:
//   1. squared    the plan is turned so the true wall direction is within 1 degree of the sheet's axes
//   2. off-axis   share of outline length (eaves + rakes) more than 3 degrees off the two dominant directions
//   3. short      outline pieces under 3 ft, beyond those the true roof has
//   4. overlaps   text boxes that overlap on the sheet: none
//   5. fill       the drawing spans at least 60% of its window on its limiting side (the largest listed scale that fits)
// The house is traced through blur and noise, so 2 and 3 are never zero; the limits are the measured values plus a margin
// (see LIMIT). node sketch-quality-test.mjs --engine <dir> prints the same table for another engine directory without
// asserting. Synthetic masks are cleaner than real ones (no pool cages, no medium-quality flights), so 2 and 3 guard
// against the outline getting worse; they do not say how square a real roof comes out.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { summarizeGT, render, rng, randomHouse, FT } from './synth.mjs';
import { loadEngine, trace } from './engine.mjs';

const require = createRequire(import.meta.url); const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RM = require('../roofmodel.js'); const jspdf = require('../vendor/jspdf/jspdf.umd.min.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const other = arg('engine', null);
const engine = other ? loadEngine(['autotrace.js', 'autotrace2.js', 'obstruction.js'].map((f) => path.resolve(other, f))) : loadEngine();

// the report code, unchanged, with the real PDF library (text widths, rotated text) and no browser
const TYPES = ['eave', 'rake', 'ridge', 'hip', 'valley', 'step', 'wall', 'transition', 'parapet', 'unspecified'];
const EDGE_TYPES = Object.fromEntries(TYPES.map((t) => [t, { label: t === 'step' ? 'Step flashing' : t === 'wall' ? 'Wall flashing' : t[0].toUpperCase() + t.slice(1) }]));
const pdf = vm.createContext({ RM, EDGE_TYPES, window: { jspdf }, console, state: {} });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'roofpdf.js'), 'utf8'), pdf, { filename: 'roofpdf.js' });

const SEEDS = [3, 7, 12, 13, 21, 30, 47, 58, 64, 77, 90, 104];
const LIMIT = { squaredDeg: 1, offAxisShare: 0.12, offAxisShareWorst: 0.30, extraShort: 14, fill: 0.6 };
const fold = (d) => { d = ((d % 90) + 90) % 90; return d > 45 ? d - 90 : d; };
const outline = (t) => t === 'eave' || t === 'rake';

// the sheet's model from a traced scene: the same fields rpModel() fills from the app state
function model(res, seed) {
  const ft = (p) => [p[0] * FT, p[1] * FT];
  const facets = res.facets.map((f, i) => ({ id: 'F' + (i + 1), f: { name: 'F' + (i + 1), excluded: false }, xy: f.poly.map(ft), status: 'measured', structure: 1 }));
  const lines = res.edges.filter((e) => TYPES.includes(e.type)).map((e, i) => { const xy = e.line.map(ft); let plan = 0; for (let k = 1; k < xy.length; k++) plan += Math.hypot(xy[k][0] - xy[k - 1][0], xy[k][1] - xy[k - 1][1]);
    return { key: String(i + 1).padStart(2, '0'), n: i + 1, e: { paired: e.paired || null }, m: { trueFt: plan * (e.factor || 1), planFt: plan }, xy, status: 'measured', type: e.type, ref: null, displayedFt: null, structure: 1 }; });
  for (const L of lines) { const a = L.xy[0], b = L.xy[1]; const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; L.facets = facets.filter((F) => F.xy.some((p, k) => RM.pointSeg(mid, p, F.xy[(k + 1) % F.xy.length]) < 1.6)).map((F) => F.id).slice(0, 3); }
  const byType = Object.fromEntries(TYPES.map((t) => [t, { true: lines.filter((L) => L.type === t).reduce((s, L) => s + L.m.trueFt, 0) }]));
  const sloped = res.facets.reduce((s, f) => s + (f.slopedSqft || 0), 0);
  const M = { kind: 'measured', src: null, review: false, status: { reasons: [] }, statusLabel: 'COMPLETE', line1: 'Synthetic house ' + seed, line2: 'design-check fixture', imagery: { label: 'Model only' }, job: '', date: 'fixture',
    facets, lines, obLines: [], zones: [], structs: [{ index: 1, name: 'Main house', facets: facets.length }], t: { sloped, predominant: 6, byType }, area: { confirmed: sloped, estimate: 0, fullKnown: true } };
  M.keys = pdf.rpKeys(M); return M;
}

const rows = [];
for (const seed of SEEDS) {
  const r = rng(seed * 7919 + 13); const wings = randomHouse(r); const gt = summarizeGT(wings); const res = trace(engine, render(wings, r));
  const M = model(res, seed); const doc = pdf.rpDoc(); doc.__rpText = []; const ctx = {};
  // the plan sheet the report uses for a traced roof: the clean overview where the build has one, else the plan-first sheet
  if (typeof pdf.rpSheetCleanPlan === 'function') pdf.rpSheetCleanPlan(doc, M, null, 1, 2, ctx); else pdf.rpSheetPlanFirst(doc, M, {}, null, 1, 2, ctx); const L = ctx.layout;
  const segs = M.lines.filter((q) => outline(q.type)).flatMap((q) => q.xy.slice(1).map((b, i) => ({ len: Math.hypot(b[0] - q.xy[i][0], b[1] - q.xy[i][1]), ang: Math.atan2(b[1] - q.xy[i][1], b[0] - q.xy[i][0]) * 180 / Math.PI }))).filter((s) => s.len > 0.05);
  const total = segs.reduce((s, q) => s + q.len, 0), dom = pdf.rpDominantAngle(M);
  const trueDeg = wings[0].th * 180 / Math.PI;
  rows.push({ seed, wings: wings.length, facets: M.facets.length, turnDeg: L.rotationDeg, squaredErr: Math.abs(fold(trueDeg - L.rotationDeg)),
    offAxis: segs.filter((q) => Math.abs(fold(q.ang - dom)) > 3).reduce((s, q) => s + q.len, 0) / total, short: segs.filter((q) => q.len < 3).length, trueShort: gt.edges.filter((e) => outline(e.type) && e.plan * FT < 3).length, pieces: segs.length,
    overlaps: pdf.rpTextOverlaps(doc.__rpText), fill: Math.max(L.fill.w, L.fill.h), scale: L.scale, keys: L.keys, scaleOk: L.scaleCheck ? L.scaleCheck.ok : null });
}
const sum = (f) => rows.reduce((s, q) => s + f(q), 0);
const agg = { squaredWorst: Math.max(...rows.map((q) => q.squaredErr)), offAxisMean: sum((q) => q.offAxis) / rows.length, offAxisWorst: Math.max(...rows.map((q) => q.offAxis)), short: sum((q) => q.short), trueShort: sum((q) => q.trueShort), pieces: sum((q) => q.pieces), overlaps: sum((q) => q.overlaps.count), fillWorst: Math.min(...rows.map((q) => q.fill)) };
for (const q of rows) console.log(`house ${String(q.seed).padStart(3)}: ${q.wings} wings, ${String(q.facets).padStart(2)} facets | turned ${q.turnDeg.toFixed(1).padStart(6)} deg, off true by ${q.squaredErr.toFixed(2)} | off-axis ${(100 * q.offAxis).toFixed(1).padStart(5)}% | outline pieces ${String(q.pieces).padStart(2)}, under 3 ft ${q.short} (true roof ${q.trueShort}) | ${q.scale}, fill ${(100 * q.fill).toFixed(0)}% | text overlaps ${q.overlaps.count}`);
console.log(`all ${rows.length} houses: squared within ${agg.squaredWorst.toFixed(2)} deg | off-axis share mean ${(100 * agg.offAxisMean).toFixed(1)}%, worst ${(100 * agg.offAxisWorst).toFixed(1)}% | outline pieces ${agg.pieces}, under 3 ft ${agg.short} (true roofs ${agg.trueShort}) | text overlaps ${agg.overlaps} | least fill ${(100 * agg.fillWorst).toFixed(0)}%`);
if (other) { console.log('(another engine: reported, not asserted)'); process.exit(0); }

for (const q of rows) {
  assert.ok(q.squaredErr <= LIMIT.squaredDeg, `house ${q.seed}: the plan is squared to the sheet within ${LIMIT.squaredDeg} degree (off by ${q.squaredErr.toFixed(2)})`);
  assert.equal(q.overlaps.count, 0, `house ${q.seed}: no text over text on the plan sheet ${JSON.stringify(q.overlaps.first)}`);
  assert.ok(q.fill >= LIMIT.fill, `house ${q.seed}: the plan spans at least ${100 * LIMIT.fill}% of its window (${(100 * q.fill).toFixed(0)}% at ${q.scale})`);
  // the clean overview records no scale check of its own (the build's self-check and planfirsttest hold the exact scale)
  assert.notEqual(q.scaleOk, false, `house ${q.seed}: the turned plan keeps its exact scale`);
  assert.equal(new Set([...q.keys.placed, ...q.keys.missed]).size, q.keys.total, `house ${q.seed}: every key is on the plan or named for the detail sheet`);
  assert.ok(q.offAxis <= LIMIT.offAxisShareWorst, `house ${q.seed}: at most ${100 * LIMIT.offAxisShareWorst}% of the outline is more than 3 degrees off the wall directions (${(100 * q.offAxis).toFixed(1)}%)`);
}
assert.ok(agg.offAxisMean <= LIMIT.offAxisShare, `on average at most ${100 * LIMIT.offAxisShare}% of the outline is more than 3 degrees off the wall directions (${(100 * agg.offAxisMean).toFixed(1)}%)`);
assert.ok(agg.short - agg.trueShort <= LIMIT.extraShort, `at most ${LIMIT.extraShort} outline pieces under 3 ft beyond the true roofs' own (${agg.short} traced, ${agg.trueShort} true)`);
console.log('ok sketch quality: squared to the sheet, outline on the wall directions, few short pieces, no text overlaps, plan fills its window');
