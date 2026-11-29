// A flat-topped object on a ridge is not a roof facet (constructed height models with exact planes; no property data).
// absorbBands() folds a small region into the plane around it when one plane holds 80% of its border, so a chimney in
// the middle of a slope disappears. The same chimney on the ridge is shared between two planes: neither holds 80%, and
// it stayed as a 0/12 facet with a ring of false eave, step and wall lines and a gap in the ridge. A flat region that
// the pitched planes around it enclose together, and that stands above every one of them, is now an object too; its
// pixels go to the plane that is the roof at each pixel (the lower one at a ridge), not to the plane nearest in height.
// Control: a flat deck that cuts the top off the ridge lies below the planes around it and is still a facet.
import assert from 'node:assert/strict';
import { FT } from './synth.mjs';
import { loadEngine, trace } from './engine.mjs';
const ctx = loadEngine();
const feet = (res, t) => res.edges.filter((e) => e.type === t).reduce((a, e) => a + e.planM * e.factor * FT, 0);
// 16 m x 10 m gable, 6/12, eaves at 3 m, ridge along the east-west axis; a flat square top of half-width `half` centred
// `off` metres north of the ridge at `rise` metres above the roof under its centre (rise < 0: a deck cut into the roof)
function scene(box) {
  const px = 0.1, L = 16, W = 10, s = 0.5, pad = 5, E0 = -L / 2 - pad, N0 = W / 2 + pad; const w = Math.round((L + 2 * pad) / px), h = Math.round((W + 2 * pad) / px);
  const dsm = new Float32Array(w * h), mask = new Uint8Array(w * h), roof = (n) => 3 + s * (W / 2 - Math.abs(n));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = E0 + (x + 0.5) * px, n = N0 - (y + 0.5) * px; if (Math.abs(e) > L / 2 || Math.abs(n) > W / 2) continue;
    let z = roof(n); if (box && Math.abs(e - 2) < box.half && Math.abs(n - box.off) < box.half) z = box.rise > 0 ? Math.max(z, roof(box.off) + box.rise) : Math.min(z, roof(box.off) + box.rise);
    dsm[y * w + x] = z; mask[y * w + x] = 1; }
  return { w, h, px, dsm, mask, E0, N0 };
}
const plain = trace(ctx, scene(null));
assert.equal(plain.facets.length, 2, 'plain gable: 2 facets');
for (const [name, box] of [['mid-slope', { half: 0.7, off: 2.5, rise: 1.2 }], ['on the ridge', { half: 0.7, off: 0, rise: 1.2 }], ['0.4 m off the ridge', { half: 0.7, off: 0.4, rise: 1.2 }]]) {
  const res = trace(ctx, scene(box)); const flat = res.facets.filter((f) => f.slope * 12 < 1.5);
  assert.equal(flat.length, 0, `chimney ${name}: kept as a ${flat.map((f) => (f.areaM2 * 10.7639).toFixed(0) + ' sq ft facet at ' + (f.slope * 12).toFixed(1) + '/12').join(', ')}`);
  assert.equal(res.facets.length, 2, `chimney ${name}: ${res.facets.length} facets, 2 expected`);
  for (const t of ['ridge', 'eave', 'rake', 'step', 'wall']) assert.ok(Math.abs(feet(res, t) - feet(plain, t)) <= 1, `chimney ${name}: ${t} ${feet(res, t).toFixed(1)} ft, ${feet(plain, t).toFixed(1)} ft without the chimney`);
  console.log(`ok chimney ${name}: 2 facets, ridge ${feet(res, 'ridge').toFixed(1)} ft, eaves ${feet(res, 'eave').toFixed(1)} ft, no step or wall flashing`);
}
{ const res = trace(ctx, scene({ half: 1.3, off: 0, rise: -0.65 })); const flat = res.facets.filter((f) => f.slope * 12 < 1.5);
  assert.equal(flat.length, 1, 'a 2.6 m flat deck cut into the ridge (below the planes around it) is still a facet');
  console.log(`ok flat deck cut into the ridge: kept as a ${(flat[0].areaM2 * 10.7639).toFixed(0)} sq ft facet at ${(flat[0].slope * 12).toFixed(1)}/12`); }
console.log('objects on a ridge: absorbed into the two planes; a flat deck below the planes is kept');
