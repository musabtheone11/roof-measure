// Subscription review lab (free/ models only).
// Phase A ranks models on seeded defects: one line of a real geometry routine is changed, and the model must name it.
//   The answer key is fixed in this file, so the ranking is scored without any model judging another.
// Phase B has the best-ranked models of three different families review the measurement engine, then a model of a
//   fourth family tries to refute each finding. Output is a list of candidate defects for a person or the integration
//   lead to verify against the code and the benchmark. Nothing here edits source or claims a defect is real.
// No paid model is ever called: only roster ids that start with free/ are selected, the prefix is never stripped, and
// the run stops if a response reports a wallet cost. Reads APINEX_API_KEY at request time; never prints it.
// Usage: node --use-env-proxy organization/review-lab.mjs <outdir> <sourceRoot> [rank|review|all] [rankingFile]
import fs from 'node:fs'; import path from 'node:path'; import { CASES, RANK_SYSTEM, rankPrompt, numbered, jsonOf, isCorrect } from './review-cases.mjs';
const BASE = 'https://api.apinex.bond/v1', OUT = process.argv[2], SRC = process.argv[3], MODE = process.argv[4] || 'all', RANKFILE = process.argv[5];
const RPM = 24, SPACING = Math.ceil(60000 / RPM), CONCURRENCY = 12; // jobs are interleaved across models so one slow route does not hold every worker
const auth = () => ({ Authorization: 'Bearer ' + process.env.APINEX_API_KEY });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nextSlot = 0, requests = 0, stopped = null; const usage = {}, throttled = {};
async function slot() { const now = Date.now(); const at = Math.max(now, nextSlot); nextSlot = at + SPACING; if (at > now) await sleep(at - now); requests++; }
async function getJSON(ep) { const r = await fetch(`${BASE}/${ep}`, { headers: auth(), signal: AbortSignal.timeout(25000) }); return r.json(); }
const family = (id) => id.replace(/^free\//, '').split(/[-.]/)[0];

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

// ---- Phase A: seeded defects (cases, prompt and pass rule in review-cases.mjs)

async function rank(models) {
  const rows = Object.fromEntries(models.map((m) => [m, { cases: {} }])); const jobs = [];
  for (const c of CASES) for (const m of models) jobs.push([m, c]);
  await pool(jobs, async ([m, c]) => {
    const r = await ask(m, RANK_SYSTEM, rankPrompt(c), 4000); const j = r.ok ? jsonOf(r.text) : null;
    const correct = isCorrect(c, j);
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
