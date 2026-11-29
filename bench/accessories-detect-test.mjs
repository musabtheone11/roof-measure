// Sanity check of the prototype in accessories-detect.mjs on a made-up roof: one sloped facet with clean, well-sized
// objects. It shows the prototype does what it says on ideal input (the real-imagery score is in ACCESSORIES_RESULTS.md)
// and where its floor is: a 0.1 m pipe is one pixel and is not reported.
//   node bench/accessories-detect-test.mjs
import { detectAccessories } from './accessories-detect.mjs';
const w = 220, h = 200, m = 0.1, n = w * h;
const plane = [0, 0.4, 5];                                    // rises to the north at about 5/12
const E0 = -11, N0 = 10; let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5);
const dsm = new Float32Array(n), R = new Uint8Array(n), G = new Uint8Array(n), B = new Uint8Array(n);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; dsm[i] = plane[1] * (N0 - (y + 0.5) * m) + plane[2] + rnd() * 0.04; const v = 110 + rnd() * 10; R[i] = G[i] = B[i] = v; }
const box = (x0, y0, x1, y1, f) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) f(y * w + x); };
box(60, 120, 68, 128, (i) => { dsm[i] += 1.0; R[i] = G[i] = B[i] = 200; });           // chimney 0.8 x 0.8 m, 1 m high
box(100, 50, 115, 54, (i) => { R[i] = G[i] = B[i] = 190; });                           // off-ridge vent 1.5 x 0.4 m, along the contour, upper slope
box(150, 100, 160, 110, (i) => { R[i] = G[i] = B[i] = 30; });                          // skylight 1 x 1 m
box(40, 60, 41, 61, (i) => { R[i] = G[i] = B[i] = 170; });                             // a pipe: one pixel
const facets = [{ poly: [[20, 20], [200, 20], [200, 180], [20, 180]], plane }];
const det = detectAccessories({ w, h, pixelM: [m, m], originEN: [E0, N0], dsm, rgb: [R, G, B], facets });
let failed = 0; const want = { chimney: 1, off_ridge_vent: 1, skylight: 1 };
for (const [k, v] of Object.entries(want)) { const ok = (det.counts[k] || 0) === v; failed += !ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${k}: ${det.counts[k] || 0} (expected ${v})`); }
{ const near = det.objects.some((o) => Math.hypot(o.x - 40.5, o.y - 60.5) < 3); const ok = !near; failed += !ok; console.log(`${ok ? 'ok  ' : 'FAIL'} a one-pixel pipe is below the floor and is not reported`); }
{ const extra = det.objects.filter((o) => o.kind !== 'unclassified').length; const ok = extra === 3; failed += !ok; console.log(`${ok ? 'ok  ' : 'FAIL'} nothing else is reported on a clean roof (${extra} objects)`); }
console.log(`\n${failed} failed`); process.exit(failed ? 1 : 0);
