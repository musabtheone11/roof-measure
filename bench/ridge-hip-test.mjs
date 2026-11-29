// Ridge or hip (constructed height models with exact planes; no property data).
// Where two planes fall away from their crossing line, the tracer calls the line a ridge when it is level and a hip when
// it rises. "Level" used to mean a rise below 0.07 per unit run whatever the pitch. A fitted plane's direction is good to
// a few degrees, and on a steep roof a few degrees already lift the crossing line past 0.07 (two 12/12 faces whose
// directions are 10 degrees off opposite cross at 0.087), so a gable ridge was reported as a hip, and the hip-corner rule
// then counted the short rakes at its "low end" as eave. The limit now scales with the shallower plane's pitch: a hip at
// a square corner rises at 0.71 x pitch or more, a ridge at a small fraction of it.
import assert from 'node:assert/strict';
import { summarizeGT, render, rng, FT } from './synth.mjs';
import { loadEngine, trace } from './engine.mjs';
const ctx = loadEngine();
const feet = (res, t) => res.edges.filter((e) => e.type === t).reduce((a, e) => a + e.planM * e.factor * FT, 0);

// 1. a 12 m x 4.4 m gable, eaves at 3 m, both faces 12/12, face directions `off` degrees away from opposite
function gable(off, s = 1) {
  const px = 0.1, L = 12, W = 4.4, pad = 5, E0 = -L / 2 - pad, N0 = W / 2 + pad; const w = Math.round((L + 2 * pad) / px), h = Math.round((W + 2 * pad) / px);
  const al = off / 2 * Math.PI / 180, dsm = new Float32Array(w * h), mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = E0 + (x + 0.5) * px, n = N0 - (y + 0.5) * px; if (Math.abs(e) > L / 2 || Math.abs(n) > W / 2) continue;
    const top = 3 + s * W / 2 + 0.6 + s * e * Math.sin(al); dsm[y * w + x] = Math.min(top - s * n * Math.cos(al), top + s * n * Math.cos(al)); mask[y * w + x] = 1; }
  return { w, h, px, dsm, mask, E0, N0 };
}
for (const off of [0, 6, 10, 14]) {
  const res = trace(ctx, gable(off)); const ridge = feet(res, 'ridge'), hip = feet(res, 'hip'), rake = feet(res, 'rake'), eave = feet(res, 'eave');
  assert.equal(res.facets.length, 2, `gable, faces ${off} deg off opposite: 2 facets`);
  assert.ok(hip < 0.5 && Math.abs(ridge - 12 * FT) <= 1.5, `gable, faces ${off} deg off opposite: ridge ${ridge.toFixed(1)} ft, hip ${hip.toFixed(1)} ft (a 39.4 ft ridge and no hip expected)`);
  assert.ok(Math.abs(eave - 24 * FT) <= 2 && rake > 4 * 2.2 * Math.SQRT2 * FT - 2.5, `gable, faces ${off} deg off opposite: eaves ${eave.toFixed(1)} ft, rakes ${rake.toFixed(1)} ft (78.7 ft of eave and about 40.8 ft of rake expected; no rake counted as eave)`);
  console.log(`ok gable 12/12, faces ${String(off).padStart(2)} deg off opposite: ridge ${ridge.toFixed(1)} ft, hip ${hip.toFixed(1)} ft, eaves ${eave.toFixed(1)} ft, rakes ${rake.toFixed(1)} ft`);
}
// 2. control: real hips stay hips at shallow, ordinary and steep pitches (a hip rises at 0.71 x pitch at a square corner)
for (const p12 of [3, 6, 12]) {
  const wings = [{ cx: 0, cy: 0, th: 0.3, L: 16, W: 9, kind: 'hip', s: p12 / 12, sEnd: p12 / 12, eaveZ: 3 }]; const gt = summarizeGT(wings);
  const res = trace(ctx, render(wings, rng(5), { clutter: false, trees: 0, noise: 0.02, blur: 1, hard: false })); const ridge = feet(res, 'ridge'), hip = feet(res, 'hip');
  assert.ok(Math.abs(hip - gt.byType.hip) <= Math.max(3, 0.03 * gt.byType.hip) && Math.abs(ridge - gt.byType.ridge) <= 3, `hip roof ${p12}/12: ridge ${ridge.toFixed(1)} / ${gt.byType.ridge.toFixed(1)} ft, hip ${hip.toFixed(1)} / ${gt.byType.hip.toFixed(1)} ft`);
  console.log(`ok hip roof ${p12}/12: ridge ${ridge.toFixed(1)} / ${gt.byType.ridge.toFixed(1)} ft, hips ${hip.toFixed(1)} / ${gt.byType.hip.toFixed(1)} ft`);
}
console.log('ridge or hip: a ridge on a steep roof stays a ridge when the fitted faces are a few degrees off opposite; real hips stay hips');
