// A hidden zone names a facet that exists and quotes that facet's pitch (synthetic tree-covered houses; no property data).
// A hidden zone is where a traced plane could continue under tree canopy: the report quotes it as "0 to X sq ft" at the
// pitch of the plane it continues. The zone was recorded against the region id of the moment the canopy was inferred.
// When a later step absorbed that region into a neighbour (a sliver, a crease band, an object on the roof), the zone
// kept the dead id: it was reported with no facet and with the absorbed region's stale plane (house 2049: "46/12, 0 to
// 96.6 sq ft" on a 4/12 roof; house 2092: 6/12 on a 9/12 roof; house 3082, where the region was an object absorbed by
// absorbBumps: 8/12 on a 5/12 roof). The zone now follows the region to the plane that took it.
import assert from 'node:assert/strict';
import { summarizeGT, render, rng, randomHouse, surfaceZ } from './synth.mjs';
import { loadEngine, trace } from './engine.mjs';
const ctx = loadEngine();
const inPoly = (q, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > q[1]) !== (ring[j][1] > q[1]) && q[0] < (ring[j][0] - ring[i][0]) * (q[1] - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c; return c; };
// pitch of the exact synthetic roof under a zone: median surface slope at points inside the zone outline
function truePitch(wps, z) { const ring = z.path.map((p) => [p.lng, p.lat]); const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]); const v = [];
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.2) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.2) { if (!inPoly([x, y], ring)) continue; const z0 = surfaceZ(wps, [x, y]), zx = surfaceZ(wps, [x + 0.02, y]), zy = surfaceZ(wps, [x, y + 0.02]); if (z0 > -Infinity && zx > -Infinity && zy > -Infinity) v.push(Math.hypot((zx - z0) / 0.02, (zy - z0) / 0.02) * 12); }
  v.sort((a, b) => a - b); return v.length ? v[v.length >> 1] : null; }
for (const seed of [2049, 2092, 3082]) {
  const r = rng(seed * 7919 + 13); const wings = randomHouse(r); const gt = summarizeGT(wings); const res = trace(ctx, render(wings, r));
  const zones = res.obstruction.hiddenZones; assert.ok(zones.length >= 1, `house ${seed}: has a hidden zone`);
  for (const z of zones) { const f = z.facet == null ? null : res.facets[z.facet]; const tp = truePitch(gt.wps, z);
    assert.ok(f, `house ${seed} ${z.id}: reported with no facet, at ${z.pitch}/12, "0 to ${z.upperSqft.toFixed(1)} sq ft" (true pitch under the zone ${tp == null ? 'n/a' : tp.toFixed(0) + '/12'})`);
    assert.equal(z.pitch, Math.round(f.slope * 12), `house ${seed} ${z.id}: zone pitch ${z.pitch}/12 is not the pitch of its facet (${(f.slope * 12).toFixed(1)}/12)`);
    assert.ok(tp == null || Math.abs(z.pitch - tp) <= 1, `house ${seed} ${z.id}: zone pitch ${z.pitch}/12, true pitch under it ${tp == null ? 'n/a' : tp.toFixed(1)}/12`);
    console.log(`ok house ${seed} ${z.id}: facet F${z.facet + 1}, ${z.pitch}/12 (true ${tp == null ? 'n/a' : tp.toFixed(0) + '/12'}), 0 to ${z.upperSqft.toFixed(1)} sq ft`); }
}
console.log('hidden zones: each names a live facet and quotes its pitch');
