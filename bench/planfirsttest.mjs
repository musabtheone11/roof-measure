// Plan-first sheet geometry (synthetic): the plan is drawn at an exact architectural scale, north up when the building is
// already square to the sheet and turned to square it when it is not (the turn is stated); rotated labels are tested
// for overlap as rotated boxes (not axis-aligned boxes), and a bent line is labelled with its true path length on its
// longest straight piece, never with its endpoint chord.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const RM = createRequire(import.meta.url)('../roofmodel.js');
const source = fs.readFileSync(new URL('../roofpdf.js', import.meta.url), 'utf8');
const slice = (a, b) => source.slice(source.indexOf(a), source.indexOf(b, source.indexOf(a)));
const ctx = vm.createContext({ RM });
vm.runInContext(slice('const rpNum', 'const rpPitch'), ctx);
vm.runInContext(slice('const RP_SCALES', '// ------------------------------------------------------------------ the plan drawing'), ctx);
vm.runInContext(slice('const rpInside', 'function rpLabelPoint'), ctx);
vm.runInContext(slice('const rpQuadHit', '// draws the plan in view V'), ctx);
const G = (name) => vm.runInContext(name, ctx);   // top-level const bindings are not context properties

// 1. scale: 1 ft on paper is exactly 72 / perIn points; north up (y grows to the north = up the page)
const M = { facets: [{ xy: [[0, 0], [60, 0], [60, 30], [0, 30]] }], lines: [], obLines: [], zones: [] };
const V = vm.runInContext('rpView', ctx)(M, { x: 40, y: 140, w: 532, h: 560 }, { padFt: 4 });
const a = V.P([0, 0]), b = V.P([60, 0]), n = V.P([0, 30]);
assert.ok(Math.abs((b[0] - a[0]) - 60 * 72 / V.perIn) < 1e-9, 'horizontal feet map at exactly the printed scale');
assert.ok(n[1] < a[1] && Math.abs(n[0] - a[0]) < 1e-9, 'north is up the page');
assert.ok(vm.runInContext('RP_SCALES', ctx).some((sc) => Math.abs(sc.perIn - V.perIn) < 1e-9 && sc.label === V.label), 'a listed architectural or engineering scale, printed as labelled');

// 1b. squared to the sheet: a traced roof drawn at 33 degrees is turned so its walls run across and up the page; lengths
// keep the printed scale, the turn is the building's own direction (within a degree), and a source sketch is never turned
{
  const th = 33 * Math.PI / 180, R = (p) => [p[0] * Math.cos(th) - p[1] * Math.sin(th), p[0] * Math.sin(th) + p[1] * Math.cos(th)];
  const ring = [[0, 0], [60, 0], [60, 30], [0, 30]].map(R); const lines = ring.map((p, i) => ({ type: i % 2 ? 'rake' : 'eave', xy: [p, ring[(i + 1) % 4]] }));
  const T = { kind: 'measured', facets: [{ xy: ring }], lines, obLines: [], zones: [] }; const box = { x: 40, y: 140, w: 532, h: 560 };
  const dom = G('rpDominantAngle')(T), rot = G('rpPlanRotation')(T, box);
  assert.ok(Math.abs(dom - 33) < 0.01, 'the dominant wall direction is the direction the walls were drawn at: ' + dom);
  assert.ok(Math.abs(rot - 33) < 0.06, 'the plan is turned by that direction (long side across the page): ' + rot);
  const W = G('rpView')(T, box, { rotDeg: rot, padFt: 4 }); const q = ring.map(W.P);
  assert.ok(Math.abs(q[0][1] - q[1][1]) < 0.06 && Math.abs(q[1][0] - q[2][0]) < 0.06, 'after the turn the long wall is level and the short wall is plumb');
  assert.ok(Math.abs(Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) - 60 * 72 / W.perIn) < 1e-9, 'a turned plan keeps the exact printed scale');
  assert.ok(W.perIn < G('rpView')(T, box, { padFt: 4 }).perIn, 'squared, the same roof draws at a larger scale than north up');
  assert.match(G('rpTurnText')(rot), /^turned 33° clockwise$/); assert.match(G('rpTurnText')(-12.5), /^turned 13° counter-clockwise$/); assert.match(G('rpTurnText')(-2.5), /^turned 2\.5° counter-clockwise$/);
  assert.equal(G('rpPlanRotation')({ ...T, kind: 'source', src: {} }, box), 0, 'a sketch reproduced from a source document keeps its own orientation');
  assert.equal(G('rpPlanRotation')({ ...T, kind: 'source', src: { squarePlan: true } }, box), rot, '... unless the job asks for it');
  // a tall building: of the two square views the one that fits the window at the larger scale (or fills it better) wins
  const tall = [[0, 0], [30, 0], [30, 80], [0, 80]]; const TL = { kind: 'measured', facets: [{ xy: tall }], lines: tall.map((p, i) => ({ type: 'eave', xy: [p, tall[(i + 1) % 4]] })), obLines: [], zones: [] };
  assert.equal(G('rpPlanRotation')(TL, box), 0, 'a building already square to the sheet is not turned');
  // a few short crooked pieces do not tilt the sheet: the long walls set the turn
  const crooked = { ...T, lines: [...lines, { type: 'eave', xy: [[0, 0], [6, 1.2]] }, { type: 'eave', xy: [[10, 0], [15, 1.4]] }] };
  assert.ok(Math.abs(G('rpDominantAngle')(crooked) - 33) < 0.01, 'short crooked pieces do not change the turn');
  assert.match(source, /Plan \$\{rpTurnText\(rot\)\} to square the building to the sheet; the arrow points to true north/, 'the sheet says the plan is turned and by how much');
  assert.match(source, /rpNorth\(doc, [^;]*, rot\)/, 'the north arrow turns with the plan');
}

// 2. rotated label boxes: two 45-degree labels whose axis-aligned boxes overlap but whose rotated boxes do not
const u = [Math.SQRT1_2, Math.SQRT1_2];
const A = G('rpQuad')([0, 0], u, 20, 3), B = G('rpQuad')([8, -8], u, 20, 3);
assert.equal(G('rpQuadHit')(A, B), false, 'parallel rotated labels side by side do not collide');
assert.equal(G('rpQuadHit')(A, G('rpQuad')([2, 2], u, 20, 3)), true, 'stacked rotated labels collide');
assert.equal(G('rpSegHit')([[-30, 0], [30, 0]], A), true, 'a drawn line through a label is detected');
assert.equal(G('rpSegHit')([[-30, 40], [30, 40]], A), false, 'a line clear of a label is not');

// 3. a bent line is labelled on its longest straight piece with its true path length (source rule)
assert.match(source, /longest straight piece of each line carries "KEY {2}length"/);
assert.match(source, /for \(let i = 1; i < L\.xy\.length; i\+\+\) \{ const d = Math\.hypot/);
assert.match(source, /L\.m\.trueFt/);
assert.ok(!/chord/i.test(slice('function rpPlanDraw', '// ----')), 'no endpoint-chord labels');
console.log('ok plan-first: exact scale, squared to the sheet with the turn stated, rotated label overlap, bent lines labelled by true length');
