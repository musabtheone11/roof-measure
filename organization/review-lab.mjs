// Subscription review lab (free/ models only).
// Phase A ranks models on seeded defects: one line of a real geometry routine is changed, and the model must name it.
//   The answer key is fixed in this file, so the ranking is scored without any model judging another.
// Phase B has the best-ranked models of three different families review the measurement engine, then a model of a
//   fourth family tries to refute each finding. Output is a list of candidate defects for a person or the integration
//   lead to verify against the code and the benchmark. Nothing here edits source or claims a defect is real.
// No paid model is ever called: only roster ids that start with free/ are selected, the prefix is never stripped, and
// the run stops if a response reports a wallet cost. Reads APINEX_API_KEY at request time; never prints it.
// Usage: node --use-env-proxy organization/review-lab.mjs <outdir> <sourceRoot> [rank|review|all] [rankingFile]
import fs from 'node:fs'; import path from 'node:path';
const BASE = 'https://api.apinex.bond/v1', OUT = process.argv[2], SRC = process.argv[3], MODE = process.argv[4] || 'all', RANKFILE = process.argv[5];
const RPM = 24, SPACING = Math.ceil(60000 / RPM), CONCURRENCY = 12; // jobs are interleaved across models so one slow route does not hold every worker
const auth = () => ({ Authorization: 'Bearer ' + process.env.APINEX_API_KEY });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nextSlot = 0, requests = 0, stopped = null; const usage = {}, throttled = {};
async function slot() { const now = Date.now(); const at = Math.max(now, nextSlot); nextSlot = at + SPACING; if (at > now) await sleep(at - now); requests++; }
async function getJSON(ep) { const r = await fetch(`${BASE}/${ep}`, { headers: auth(), signal: AbortSignal.timeout(25000) }); return r.json(); }
const jsonOf = (t) => { if (typeof t !== 'string') return null; const s = t.replace(/```[a-z]*\n?/gi, '').replace(/```/g, ''); const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };
const family = (id) => id.replace(/^free\//, '').split(/[-.]/)[0];
const numbered = (lines, from = 1) => lines.map((l, i) => `${String(from + i).padStart(4)}| ${l}`).join('\n');

async function ask(model, system, user, maxTokens) {
  if (!model.startsWith('free/')) throw new Error('refusing a model outside the subscription: ' + model);
  const body = { model, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
  for (let attempt = 0; attempt < 2; attempt++) {
    if (stopped) return { ok: false, error: 'stopped' };
    await slot(); const t0 = Date.now();
    try {
      const r = await fetch(`${BASE}/chat/completions`, { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(180000) });
      if (r.status === 429 || r.status >= 500) { throttled[r.status] = (throttled[r.status] || 0) + 1; console.log(JSON.stringify({ event: 'backoff', model, http: r.status, retryAfter: r.headers.get('retry-after') })); if (attempt === 0) { await sleep(Math.min(60000, (Number(r.headers.get('retry-after')) || 8) * 1000)); continue; } return { ok: false, http: r.status, ms: Date.now() - t0 }; }
      if (!r.ok) return { ok: false, http: r.status, ms: Date.now() - t0 };
      const d = await r.json(), u = d.usage || {}, m = d.choices?.[0]?.message;
      if (u.cost_tokens > 0) stopped = `wallet cost reported for ${model}`;
      const row = (usage[model] ||= { calls: 0, prompt: 0, completion: 0 }); row.calls++; row.prompt += u.prompt_tokens || 0; row.completion += u.completion_tokens || 0;
      return { ok: true, ms: Date.now() - t0, returned: d.model, text: typeof m?.content === 'string' ? m.content : '', finish: d.choices?.[0]?.finish_reason || null };
    } catch (e) { if (attempt === 0 && e.name !== 'AbortError' && e.name !== 'TimeoutError') { await sleep(3000); continue; } return { ok: false, http: 0, ms: Date.now() - t0, error: e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'network' }; }
  }
}
async function pool(jobs, fn) { const q = jobs.slice(); await Promise.all(Array.from({ length: CONCURRENCY }, async () => { for (;;) { const j = q.shift(); if (j === undefined || stopped) return; await fn(j); } })); }

// ---- Phase A: seeded defects. `code` is a correct routine from this project, one statement per line.
// `bad` = [line number, replacement]; a case without `bad` is a control with no defect.
const CASES = [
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
const RANK_SYSTEM = 'You review JavaScript from a roof measurement program. Answer with JSON only.';
const rankPrompt = (c) => { const lines = c.code.split('\n'); if (c.bad) { if (lines[c.bad[0] - 1] === c.bad[1]) throw new Error('mutation is a no-op: ' + c.id); lines[c.bad[0] - 1] = c.bad[1]; }
  return `The routine below either is correct or has exactly one defect on a single line that makes its result wrong. Comments describe the intended behaviour and are correct. Lines are numbered.\n\n${numbered(lines)}\n\nReturn only JSON: {"defect":true or false,"line":the line number or null,"corrected":"the corrected line" or null}.`; };

async function rank(models) {
  const rows = Object.fromEntries(models.map((m) => [m, { cases: {} }])); const jobs = [];
  for (const c of CASES) for (const m of models) jobs.push([m, c]);
  await pool(jobs, async ([m, c]) => {
    const r = await ask(m, RANK_SYSTEM, rankPrompt(c), 4000); const j = r.ok ? jsonOf(r.text) : null;
    const correct = !!j && (c.bad ? j.defect === true && Number(j.line) === c.bad[0] : j.defect === false);
    rows[m].cases[c.id] = { ok: r.ok, http: r.http ?? 200, ms: r.ms, parsed: !!j, correct, said: j ? { defect: j.defect, line: j.line ?? null } : null, identityMismatch: r.ok && r.returned !== m };
    console.log(JSON.stringify({ event: 'rank', model: m, case: c.id, ok: r.ok, correct, ms: r.ms }));
  });
  const seeded = CASES.filter((c) => c.bad).map((c) => c.id), controls = CASES.filter((c) => !c.bad).map((c) => c.id);
  for (const [m, row] of Object.entries(rows)) {
    const got = (ids) => ids.filter((id) => row.cases[id]?.correct).length, ans = Object.values(row.cases).filter((x) => x.ok).length;
    Object.assign(row, { family: family(m), answered: ans, found: got(seeded), seeded: seeded.length, cleanPassed: got(controls), controls: controls.length,
      score: Number(((got(seeded) + got(controls)) / CASES.length).toFixed(3)), medianMs: Object.values(row.cases).map((x) => x.ms || 0).sort((a, b) => a - b)[Math.floor(CASES.length / 2)] });
  }
  return rows;
}

// ---- Phase B: review of the measurement engine
const FILES = ['roofmodel.js', 'autotrace2.js', 'obstruction.js'];
function chunks() {
  const out = [];
  for (const f of FILES) {
    const L = fs.readFileSync(path.join(SRC, f), 'utf8').split('\n'); const starts = [];
    L.forEach((l, i) => { if (/^\s{0,4}(?:async\s+)?function\s+[A-Za-z0-9_$]+\s*\(/.test(l)) starts.push(i); });
    const head = L.slice(0, starts[0] ?? 0); let from = starts[0] ?? 0, size = 0, k = 0;
    const flush = (to) => { if (to > from) out.push({ id: `${f}#${++k}`, file: f, from: from + 1, to, head: numbered(head).slice(0, 14000), body: numbered(L.slice(from, to), from + 1) }); from = to; size = 0; };
    for (let s = 0; s < starts.length; s++) { const end = starts[s + 1] ?? L.length; const bytes = L.slice(starts[s], end).join('\n').length; if (size && size + bytes > 16000) flush(starts[s]); size += bytes; }
    flush(L.length);
  }
  return out;
}
const REVIEW_SYSTEM = 'You are a senior engineer reviewing the geometry code of a roof measurement program that turns aerial elevation data into roof areas, pitches and edge lengths. Report only defects that would produce a wrong number, a crash or a wrongly classified edge. Do not report style, naming, performance or missing features. If you are not sure a defect is real, leave it out. Answer with JSON only.';
const reviewPrompt = (c) => `File ${c.file}. First the file header (constants and helpers) for reference, then the section under review (lines ${c.from}-${c.to}). Review only the section.\n\n--- header ---\n${c.head}\n\n--- section under review ---\n${c.body}\n\nReturn only JSON: {"findings":[{"line":number,"function":"name","defect":"what is wrong, in one or two sentences","trigger":"a concrete input or condition that shows it","effect":"the wrong result","confidence":0 to 1}]}. Return {"findings":[]} if you find nothing. At most 4 findings.`;
const REFUTE_SYSTEM = 'You are checking another engineer\'s bug reports against the code. Most reports of this kind are wrong: the code is usually correct and the reporter misread it. For each report, trace the code and decide. Answer with JSON only.';
const refutePrompt = (c, list) => `File ${c.file}.\n\n--- header ---\n${c.head}\n\n--- section (lines ${c.from}-${c.to}) ---\n${c.body}\n\n--- reports ---\n${list.map((f, i) => `#${i + 1} line ${f.line} (${f.function || '?'}): ${f.defect} Trigger: ${f.trigger || 'not given'}. Effect: ${f.effect || 'not given'}.`).join('\n')}\n\nReturn only JSON: {"verdicts":[{"report":number,"verdict":"real" or "not real" or "cannot tell","reason":"one or two sentences that cite the code"}]}.`;

async function review(ranking) {
  const order = Object.entries(ranking).filter(([, r]) => r.answered >= CASES.length - 1).sort((a, b) => b[1].score - a[1].score || a[1].medianMs - b[1].medianMs);
  const picked = []; for (const [m, r] of order) { if (!picked.some((p) => p.family === r.family)) picked.push({ model: m, family: r.family, score: r.score }); if (picked.length === 4) break; }
  if (picked.length < 4) throw new Error('need four model families that completed the ranking');
  const reviewers = picked.slice(0, 3), refuter = picked[3], cs = chunks(), found = Object.fromEntries(cs.map((c) => [c.id, []])), failed = [];
  console.log(JSON.stringify({ event: 'review-start', chunks: cs.length, reviewers: reviewers.map((r) => r.model), refuter: refuter.model }));
  const jobs = []; for (const c of cs) for (const r of reviewers) jobs.push([c, r.model]);
  await pool(jobs, async ([c, m]) => {
    const r = await ask(m, REVIEW_SYSTEM, reviewPrompt(c), 6000); const j = r.ok ? jsonOf(r.text) : null;
    if (!j || !Array.isArray(j.findings)) { failed.push({ chunk: c.id, model: m, stage: 'review', http: r.http ?? null, error: r.error ?? (r.ok ? 'unparsed' : null) }); console.log(JSON.stringify({ event: 'review', chunk: c.id, model: m, ok: false })); return; }
    const list = j.findings.filter((f) => f && Number.isFinite(Number(f.line)) && Number(f.line) >= c.from && Number(f.line) <= c.to && typeof f.defect === 'string').slice(0, 4);
    for (const f of list) found[c.id].push({ line: Number(f.line), function: String(f.function || '').slice(0, 60), defect: f.defect.slice(0, 500), trigger: String(f.trigger || '').slice(0, 400), effect: String(f.effect || '').slice(0, 300), confidence: Number(f.confidence) || null, reviewer: m });
    console.log(JSON.stringify({ event: 'review', chunk: c.id, model: m, ok: true, findings: list.length }));
  });
  await pool(cs.filter((c) => found[c.id].length), async (c) => {
    const list = found[c.id], r = await ask(refuter.model, REFUTE_SYSTEM, refutePrompt(c, list), 6000), j = r.ok ? jsonOf(r.text) : null;
    if (!j || !Array.isArray(j.verdicts)) { failed.push({ chunk: c.id, model: refuter.model, stage: 'refute', http: r.http ?? null }); return; }
    for (const v of j.verdicts) { const f = list[Number(v.report) - 1]; if (f) { f.verdict = String(v.verdict || '').toLowerCase(); f.verdictReason = String(v.reason || '').slice(0, 400); } }
    console.log(JSON.stringify({ event: 'refute', chunk: c.id, reports: list.length }));
  });
  const all = []; for (const c of cs) for (const f of found[c.id]) { const same = found[c.id].filter((g) => g.reviewer !== f.reviewer && Math.abs(g.line - f.line) <= 2).length; all.push({ file: c.file, chunk: c.id, ...f, verdict: f.verdict || 'unchecked', agreeingReviewers: same }); }
  const weight = (f) => (f.verdict === 'real' ? 2 : f.verdict === 'cannot tell' ? 1 : f.verdict === 'unchecked' ? 1 : 0) + f.agreeingReviewers;
  all.sort((a, b) => weight(b) - weight(a) || (b.confidence || 0) - (a.confidence || 0));
  return { reviewers, refuter, chunks: cs.map((c) => ({ id: c.id, lines: [c.from, c.to] })), failed, findings: all };
}

fs.mkdirSync(OUT, { recursive: true });
const before = { subscription: await getJSON('subscription'), balance: await getJSON('balance') };
const models = (await getJSON('models')).data.map((m) => m.id).filter((id) => id.startsWith('free/') && !id.includes('drex')); // drex answers only on the Decisions route
console.log(JSON.stringify({ event: 'start', mode: MODE, models: models.length, tokens_used: before.subscription.tokens_used, balance_usd: before.balance.balance_usd }));
let ranking = RANKFILE ? JSON.parse(fs.readFileSync(RANKFILE, 'utf8')).ranking : null, reviewed = null;
if (MODE !== 'review') { ranking = await rank(models); fs.writeFileSync(path.join(OUT, 'ranking.json'), JSON.stringify({ generatedAt: new Date().toISOString(), cases: CASES.map((c) => ({ id: c.id, seededLine: c.bad?.[0] ?? null })), ranking }, null, 1)); }
if (MODE !== 'rank' && !stopped) { reviewed = await review(ranking); fs.writeFileSync(path.join(OUT, 'findings.json'), JSON.stringify({ generatedAt: new Date().toISOString(), note: 'Candidate defects reported by models. None is verified. Each must be checked against the code and the benchmark before any change.', ...reviewed }, null, 1)); }
const after = { subscription: await getJSON('subscription'), balance: await getJSON('balance') };
const account = { requests, stopped, throttled, tokens: Object.values(usage).reduce((s, u) => s + u.prompt + u.completion, 0), usage, tokens_used_before: before.subscription.tokens_used, tokens_used_after: after.subscription.tokens_used,
  wallet_spent_usd: Number((before.balance.balance_usd - after.balance.balance_usd).toFixed(6)) };
fs.writeFileSync(path.join(OUT, 'account.json'), JSON.stringify(account, null, 1));
console.log(JSON.stringify({ event: 'done', requests, stopped, tokens: account.tokens, wallet_spent_usd: account.wallet_spent_usd, tokens_used_after: account.tokens_used_after, findings: reviewed?.findings.length ?? null }));
