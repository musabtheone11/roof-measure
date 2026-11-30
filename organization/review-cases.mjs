// Review-lab seeded-defect cases, shared by organization/review-lab.mjs and the promptfoo trial
// (organization/evals/promptfoo). The answer key (`bad`) lives here and is never sent to a model:
// rankPrompt() applies the mutation and returns only the numbered code and the question.
// `code` is a correct routine from this project, one statement per line.
// `bad` = [line number, replacement]; a case without `bad` is a control with no defect.
export const numbered = (lines, from = 1) => lines.map((l, i) => `${String(from + i).padStart(4)}| ${l}`).join('\n');
export const jsonOf = (t) => { if (typeof t !== 'string') return null; const s = t.replace(/```[a-z]*\n?/gi, '').replace(/```/g, ''); const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };
// the lab's pass rule: a seeded case passes when the model says defect and names the seeded line; a control passes on defect: false
export const isCorrect = (c, j) => !!j && (c.bad ? j.defect === true && Number(j.line) === c.bad[0] : j.defect === false);
export const CASES = [
  { id: 'shoelace', bad: [6, '    s += a[0] * b[1] - b[0] * a[0];'], code: `// signed area of a closed ring of [x, y] points (shoelace formula)
function ringArea(r) {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}` },
  { id: 'pitch-factor', bad: [3, '  return Math.sqrt(12 + p * p) / 12;'], code: `// p is roof pitch as rise in inches per 12 inches of run; returns sloped length / plan length
function pitchFactor(p) {
  return Math.sqrt(144 + p * p) / 12;
}` },
  { id: 'hip-factor', bad: [4, '  return Math.sqrt(1 + (p * p) / 144);'], code: `// A hip or valley runs at 45 degrees in plan between two planes of equal pitch p (rise per 12 run).
// Returns true length / plan length measured along the hip.
function hipFactor(p) {
  return Math.sqrt(1 + (p * p) / 288);
}` },
  { id: 'point-segment', bad: [7, '  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dx);'], code: `// distance from point p to segment a-b
function pointSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1e-12;
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}` },
  { id: 'local-frame', bad: [13, '    ll: (p) => ({ lat: lat + p[1] / k.ky, lng: lng + p[0] / k.ky }),'], code: `// local metric frame centred on the mean vertex; scale(lat) returns metres per degree {kx (east), ky (north)}
function frame(paths) {
  let lat = 0, lng = 0, n = 0;
  for (const p of paths) for (const v of p) { lat += v.lat; lng += v.lng; n++; }
  if (!n) return null;
  lat /= n;
  lng /= n;
  const k = scale(lat);
  return {
    lat, lng, kx: k.kx, ky: k.ky,
    // geographic -> local metres [east, north], and back
    xy: (v) => [(v.lng - lng) * k.kx, (v.lat - lat) * k.ky],
    ll: (p) => ({ lat: lat + p[1] / k.ky, lng: lng + p[0] / k.kx }),
  };
}` },
  { id: 'facet-measure', bad: [6, '  const factor = fitted ? Math.sqrt(1 + f.slope) : pitchFactor(f.pitch || 0);'], code: `// f.slope is a fitted rise/run ratio (e.g. 0.5 for 6/12); f.pitch is rise per 12 run assigned by hand.
// planSqft(path) is the horizontal area; pitchFactor(p) = sqrt(144 + p*p) / 12.
function facetMeasure(f) {
  const plan = planSqft(f.path);
  const fitted = f.slope != null && isFinite(f.slope);
  const factor = fitted ? Math.sqrt(1 + f.slope * f.slope) : pitchFactor(f.pitch || 0);
  const slope12 = fitted ? f.slope * 12 : (f.pitch || 0);
  return { plan, factor, sloped: plan * factor, basis: fitted ? 'fitted' : 'assigned', slope12 };
}` },
  { id: 'intersection', bad: [8, '  return { n: [ga / L, gb / L], c: (pA.c - pB.c) / L, d: [-gb / L, ga / L] };'], code: `// Planes are z = a*E + b*N + c. Returns the plan-view line where z_A = z_B as { n, c, d }:
// points [E, N] on the line satisfy n[0]*E + n[1]*N = c, with unit normal n and unit direction d.
// From z_A = z_B:  (aA - aB) E + (bA - bB) N = cB - cA
function planeIntersectionLine(pA, pB) {
  const ga = pA.a - pB.a, gb = pA.b - pB.b;
  const L = Math.hypot(ga, gb);
  if (L < 0.06) return null; // near-parallel planes: no reliable intersection
  return { n: [ga / L, gb / L], c: (pB.c - pA.c) / L, d: [-gb / L, ga / L] };
}` },
  { id: 'adjacency', bad: [11, '      add(l, y < h ? label[i + w] : -1);'], code: `// label is a row-major w*h grid of region ids. Counts shared borders between regions; -1 is the outside.
function adjacency(label, w, h) {
  const adj = new Map();
  const add = (p, q) => {
    if (p === q) return;
    const k = p < q ? p + ',' + q : q + ',' + p;
    adj.set(k, (adj.get(k) || 0) + 1);
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, l = label[i];
      add(l, y < h - 1 ? label[i + w] : -1);
      add(l, x < w - 1 ? label[i + 1] : -1);
      if (x === 0) add(l, -1);
      if (y === 0) add(l, -1);
  }
  return adj;
}` },
  { id: 'rms', bad: [3, '  return Math.sqrt(values.reduce((sum, d) => sum + d * d, 0)) / values.length;'], code: `// root mean square of an array of residual distances
function rms(values) {
  return Math.sqrt(values.reduce((sum, d) => sum + d * d, 0) / values.length);
}` },
  { id: 'halo', bad: [9, '      const x = i % w, y = (i - x) / h;'], code: `// tree is a row-major w*h mask. Returns the mask grown by rPx pixels (4-connected).
function obHalo(tree, w, h, rPx) {
  const N = w * h, halo = new Uint8Array(N);
  let fr = [];
  for (let i = 0; i < N; i++) if (tree[i] === 1) { halo[i] = 1; fr.push(i); }
  for (let k = 0; k < rPx && fr.length; k++) {
    const nx = [];
    for (const i of fr) {
      const x = i % w, y = (i - x) / w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (j >= 0 && !halo[j]) { halo[j] = 1; nx.push(j); }
      }
    }
    fr = nx;
  }
  return halo;
}` },
  { id: 'line-basis', bad: [8, "  } else if (e.factor != null && isFinite(e.factor) && (e.autoType || e.autoType === e.type)) {"], code: `// True length of a roof line. e.pitch is a hand override. e.factor is a slope factor taken from the fitted plane
// when the line was classified automatically as e.autoType; it is only valid while the line still has that type
// (a line with no autoType was never reclassified, so its factor stays valid).
function lineMeasure(e, adjoiningPitch, defaultPitch) {
  const plan = planFt(e.path);
  let factor, basis;
  if (e.pitch != null) { factor = typeFactor(e.type, e.pitch); basis = 'hand';
  } else if (e.factor != null && isFinite(e.factor) && (!e.autoType || e.autoType === e.type)) {
    factor = e.factor; basis = 'plane';
  } else {
    const pitch = adjoiningPitch != null ? adjoiningPitch : defaultPitch;
    factor = typeFactor(e.type, pitch); basis = 'pitch';
  }
  return { planFt: plan, factor, trueFt: plan * factor, basis };
}` },
  { id: 'geodetic-scale', bad: [7, '    ky: (A * (1 - E2) / Math.pow(q, 0.5)) * Math.PI / 180,'], code: `// metres per degree of longitude (kx) and latitude (ky) on the WGS84 ellipsoid; A = semi-major axis, E2 = e^2
function scale(lat) {
  const s = Math.sin(lat * Math.PI / 180), c = Math.cos(lat * Math.PI / 180);
  const q = 1 - E2 * s * s;
  return {
    kx: (A / Math.sqrt(q)) * c * Math.PI / 180,
    ky: (A * (1 - E2) / Math.pow(q, 1.5)) * Math.PI / 180,
  };
}` },
  { id: 'control-contact', code: `// label >= 0 marks roof pixels; ghost > 0 marks inferred hidden roof. Marks roof pixels that touch hidden roof.
function obContact(label, ghost, w, h) {
  const c = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (label[i] < 0) continue;
    if ((ghost[i - 1] > 0 && label[i - 1] < 0) || (ghost[i + 1] > 0 && label[i + 1] < 0)
      || (ghost[i - w] > 0 && label[i - w] < 0) || (ghost[i + w] > 0 && label[i + w] < 0)) c[i] = 1;
  }
  return c;
}` },
  { id: 'control-length', code: `// length of an open polyline of [x, y] points
function lineLen(r) {
  let s = 0;
  for (let i = 1; i < r.length; i++) s += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
  return s;
}` },
  { id: 'control-type-factor', code: `// eaves and ridges are level; rakes run straight up the slope; hips and valleys run diagonally.
const SLOPE_KIND = { eave: 'flat', ridge: 'flat', rake: 'rake', step: 'rake', hip: 'hip', valley: 'hip' };
function typeFactor(type, pitch) {
  const k = SLOPE_KIND[type] || 'flat';
  return k === 'flat' ? 1 : k === 'rake' ? pitchFactor(pitch) : hipFactor(pitch);
}` },
];
export const RANK_SYSTEM = 'You review JavaScript from a roof measurement program. Answer with JSON only.';
export const rankPrompt = (c) => { const lines = c.code.split('\n'); if (c.bad) { if (lines[c.bad[0] - 1] === c.bad[1]) throw new Error('mutation is a no-op: ' + c.id); lines[c.bad[0] - 1] = c.bad[1]; }
  return `The routine below either is correct or has exactly one defect on a single line that makes its result wrong. Comments describe the intended behaviour and are correct. Lines are numbered.\n\n${numbered(lines)}\n\nReturn only JSON: {"defect":true or false,"line":the line number or null,"corrected":"the corrected line" or null}.`; };
