// Subscription model trials (free/ models only). Deterministically scored project tasks; no paid model is ever called:
// only roster ids that start with free/ are selected, the prefix is never stripped, and the run stops if any response
// reports a wallet cost. Reads APINEX_API_KEY from the environment at request time; never prints it.
// Usage: CATALOG=organization/model-catalog.json node --use-env-proxy organization/model-trials.mjs <outdir> [modelFilter]
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const BASE = 'https://api.apinex.bond/v1', OUT = process.argv[2], FILTER = process.argv[3] || '';
const RPM = 24, SPACING = Math.ceil(60000 / RPM), CONCURRENCY = 4;
const auth = () => ({ Authorization: 'Bearer ' + process.env.APINEX_API_KEY });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nextSlot = 0, requests = 0;
async function slot() { const now = Date.now(); const at = Math.max(now, nextSlot); nextSlot = at + SPACING; if (at > now) await sleep(at - now); requests++; }
async function getJSON(ep) { const r = await fetch(`${BASE}/${ep}`, { headers: auth(), signal: AbortSignal.timeout(25000) }); return r.json(); }
const weights = (() => { try { return Object.fromEntries(JSON.parse(fs.readFileSync(process.env.CATALOG, 'utf8')).models.map((m) => [m.id, m])); } catch { return {}; } })();
const jsonOf = (t) => { if (typeof t !== 'string') return null; const s = t.replace(/```[a-z]*\n?/gi, '').replace(/```/g, ''); const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };
const near = (v, truth, tol = 0.002) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v - truth) <= Math.max(Math.abs(truth) * tol, 0.051);
const png = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'model-trials-fixture.png')).toString('base64');
const L = '(0,0),(40,0),(40,22),(18,22),(18,36),(0,36)';
function runCode(code) {
  const src = String(code || '').replace(/```[a-z]*\n?/gi, '').replace(/```/g, '');
  const harness = `const src=Buffer.from(process.argv[1],'base64').toString();let f;try{f=new Function(src+';return typeof polygonArea==="function"?polygonArea:null')();}catch(e){console.log(JSON.stringify({error:'compile'}));process.exit(0)}
if(!f){console.log(JSON.stringify({error:'missing'}));process.exit(0)}
const tests=[[[[0,0],[4,0],[4,4],[0,4]],16],[[[0,0],[40,0],[40,22],[18,22],[18,36],[0,36]],1132],[[[0,0],[4,0],[0,3]],6],[[[0,3],[4,0],[0,0]],6]];
let ok=0;for(const [p,a] of tests){try{if(Math.abs(f(p)-a)<1e-6)ok++;}catch(e){}}console.log(JSON.stringify({ok,total:tests.length}))`;
  const r = spawnSync(process.execPath, ['--permission', '-e', harness, Buffer.from(src).toString('base64')], { encoding: 'utf8', timeout: 8000 });
  try { const j = JSON.parse((r.stdout || '').trim().split('\n').pop()); return j.total ? j.ok / j.total : 0; } catch { return 0; }
}
const TASKS = [
  { id: 'json', cat: 'structured', user: 'Return exactly this JSON object and nothing else: {"ok":true,"sum":N} where N is 1847 + 2968.', score: (t) => { const j = jsonOf(t); return j && j.ok === true && j.sum === 4815 ? 1 : 0; } },
  { id: 'slope', cat: 'math', user: 'Roof plane 1 has a plan (horizontal) area of 1850.0 sq ft at a 6/12 pitch. Roof plane 2 has a plan area of 940.0 sq ft at a 9/12 pitch. Sloped area = plan area x sqrt(1 + (rise/run)^2). Return only JSON {"plane1_sloped_sqft":number,"plane2_sloped_sqft":number,"total_squares":number}, where total_squares = total sloped area / 100. Round each to 1 decimal.',
    score: (t) => { const j = jsonOf(t) || {}; return (near(j.plane1_sloped_sqft, 2068.4) + near(j.plane2_sloped_sqft, 1175.0) + near(j.total_squares, 32.4, 0.004)) / 3; } },
  { id: 'hip', cat: 'math', user: 'On a hip roof the pitch is 6/12 and the horizontal run from each eave to the ridge end is 14 ft, so the hip runs diagonally over a 14 ft by 14 ft square in plan. Return only JSON {"rise_ft":number,"hip_plan_ft":number,"hip_true_ft":number} rounded to 2 decimals.',
    score: (t) => { const j = jsonOf(t) || {}; return (near(j.rise_ft, 7) + near(j.hip_plan_ft, 19.8, 0.003) + near(j.hip_true_ft, 21, 0.003)) / 3; } },
  { id: 'polygon', cat: 'math', user: `A building footprint in feet has corners in order ${L}. Return only JSON {"plan_area_sqft":number,"perimeter_ft":number}.`,
    score: (t) => { const j = jsonOf(t) || {}; return (near(j.plan_area_sqft, 1132) + near(j.perimeter_ft, 152)) / 2; } },
  { id: 'code', cat: 'coding', user: 'Write a JavaScript function polygonArea(points) where points is an array of [x, y] pairs. It returns the absolute area by the shoelace formula for either winding order. Return only the code, no explanation.', score: (t) => runCode(t) },
  { id: 'edges', cat: 'roof-reasoning', user: 'Classify roof edges as "ridge", "hip", "valley", "eave" or "rake". E1 is shared by planes A and B, is horizontal and is the highest edge of both. E2 belongs only to plane A, is horizontal and is its lowest edge. E3 belongs only to plane A and slopes from the eave up to the ridge at a gable end. E4 is shared by planes A and C, slopes, and the planes meet in an inside (concave) corner. E5 is shared by planes B and D, slopes, and the planes meet at an outside (convex) corner. Return only JSON {"E1":"...","E2":"...","E3":"...","E4":"...","E5":"..."}.',
    score: (t) => { const j = jsonOf(t) || {}, truth = { E1: 'ridge', E2: 'eave', E3: 'rake', E4: 'valley', E5: 'hip' }; return Object.keys(truth).filter((k) => String(j[k]).toLowerCase() === truth[k]).length / 5; } },
  { id: 'extract', cat: 'extraction', json: true, user: 'Extract the measurements from this synthetic report as JSON with decimal feet: {"area_sqft":number,"squares":number,"ridge_ft":number,"hip_ft":number,"valley_ft":number,"eave_ft":number,"rake_ft":number,"pitch":"x/12"}.\n\nROOF SUMMARY\nTotal roof area: 2,847 sq ft (28.47 squares)\nRidges: 64 ft 3 in\nHips: 0 ft\nValleys: 31 ft 6 in\nEaves: 148 ft\nRakes: 96 ft 9 in\nPredominant pitch: 6/12\nNote: waste is not included.',
    score: (t) => { const j = jsonOf(t) || {}; return (near(j.area_sqft, 2847) + near(j.squares, 28.47) + near(j.ridge_ft, 64.25) + near(j.hip_ft, 0) + near(j.valley_ft, 31.5) + near(j.eave_ft, 148) + near(j.rake_ft, 96.75) + (String(j.pitch).replace(/\s/g, '') === '6/12')) / 8; } },
  { id: 'vision', cat: 'vision', image: true, user: 'Look at the image. Return only JSON {"number":N,"outline_sides":S,"triangle_color":"..."} where N is the number written in the image, S is the number of straight sides of the black outline, and triangle_color is the colour of the filled triangle.',
    score: (t) => { const j = jsonOf(t) || {}; return ((j.number === 42) + (j.outline_sides === 6) + (/red/i.test(String(j.triangle_color)))) / 3; } },
  { id: 'tools', cat: 'tools', tools: true, user: 'Use the provided function to look up the roof area for the address "12 Test Lane".', score: () => 0 },
  { id: 'stream', cat: 'streaming', stream: true, user: 'Return exactly this JSON object and nothing else: {"ok":true}', score: (t) => (jsonOf(t)?.ok === true ? 1 : 0) },
];
async function call(model, task) {
  const content = task.image ? [{ type: 'text', text: task.user }, { type: 'image_url', image_url: { url: 'data:image/png;base64,' + png } }] : task.user;
  const body = { model, max_tokens: 3000, messages: [{ role: 'user', content }], ...(task.json ? { response_format: { type: 'json_object' } } : {}), ...(task.stream ? { stream: true, stream_options: { include_usage: true } } : {}),
    ...(task.tools ? { tools: [{ type: 'function', function: { name: 'get_roof_area', description: 'Look up a roof area by address', parameters: { type: 'object', properties: { address: { type: 'string' } }, required: ['address'] } } }], tool_choice: 'auto' } : {}) };
  for (let attempt = 0; attempt < 2; attempt++) {
    await slot(); const t0 = Date.now();
    try {
      const r = await fetch(`${BASE}/chat/completions`, { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(120000) });
      if (r.status === 429 || r.status >= 500) { if (attempt === 0) { await sleep(Math.min(60000, (Number(r.headers.get('retry-after')) || 8) * 1000)); continue; } return { ok: false, http: r.status, ms: Date.now() - t0 }; }
      if (!r.ok) return { ok: false, http: r.status, ms: Date.now() - t0, error: (await r.text()).slice(0, 160).replace(/sk-[\w-]+/g, '[redacted]') };
      let text = '', usage = null, returned = null, toolCall = null, usageInStream = false, finish = null;
      if (task.stream) {
        const raw = await r.text();
        for (const line of raw.split('\n')) { if (!line.startsWith('data:') || line.includes('[DONE]')) continue; try { const d = JSON.parse(line.slice(5)); returned = d.model || returned; if (d.usage) { usage = d.usage; usageInStream = true; } for (const c of d.choices || []) { text += c.delta?.content || ''; finish = c.finish_reason || finish; } } catch { /* partial line */ } }
      } else {
        const d = await r.json(); returned = d.model; usage = d.usage || null; const m = d.choices?.[0]?.message; text = typeof m?.content === 'string' ? m.content : ''; finish = d.choices?.[0]?.finish_reason || null;
        toolCall = m?.tool_calls?.[0]?.function?.name || null;
      }
      return { ok: true, http: 200, ms: Date.now() - t0, returned, text, finish, toolCall, usageInStream, prompt: usage?.prompt_tokens ?? null, completion: usage?.completion_tokens ?? null, reasoning: usage?.completion_tokens_details?.reasoning_tokens ?? null, cost_tokens: usage?.cost_tokens ?? null };
    } catch (e) { if (attempt === 0 && e.name !== 'AbortError') { await sleep(3000); continue; } return { ok: false, http: 0, ms: Date.now() - t0, error: e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'network' }; }
  }
}
const before = { subscription: await getJSON('subscription'), balance: await getJSON('balance') };
const roster = (await getJSON('models')).data.map((m) => m.id);
const models = roster.filter((id) => id.startsWith('free/') && id.includes(FILTER)); // subscription-covered ids only; the prefix is never stripped
console.log(JSON.stringify({ event: 'start', models: models.length, tasks: TASKS.length, tokens_used: before.subscription.tokens_used, balance_usd: before.balance.balance_usd }));
const results = {}; const queue = []; let wallet = before.balance.balance_usd, stopped = null;
for (const model of models) { results[model] = { tasks: {} }; for (const task of TASKS) queue.push([model, task]); }
async function worker() {
  for (;;) {
    const job = queue.shift(); if (!job || stopped) return; const [model, task] = job;
    const r = await call(model, task); let score = 0;
    if (r.ok) {
      if (r.returned !== model) r.identityMismatch = true;
      if (r.cost_tokens > 0) { stopped = `wallet cost reported for ${model}`; }
      score = task.tools ? (r.toolCall === 'get_roof_area' ? 1 : 0) : task.score(r.text);
    }
    const { text, ...rest } = r; results[model].tasks[task.id] = { ...rest, score: Number(score.toFixed(3)), sample: r.ok ? String(text || '').slice(0, 90) : undefined };
    console.log(JSON.stringify({ event: 'task', model, task: task.id, ok: r.ok, http: r.http, score: Number(score.toFixed(2)), ms: r.ms }));
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
const after = { subscription: await getJSON('subscription'), balance: await getJSON('balance') };
for (const [model, row] of Object.entries(results)) {
  const t = Object.values(row.tasks), okT = t.filter((x) => x.ok), w = weights[model]?.allowanceWeight ?? null, tokens = okT.reduce((s, x) => s + (x.prompt || 0) + (x.completion || 0), 0);
  const lat = okT.map((x) => x.ms).sort((a, b) => a - b), cat = {};
  for (const task of TASKS) { const x = row.tasks[task.id]; if (x) (cat[task.cat] ||= []).push(x.score); }
  Object.assign(row, { weight: w, context: weights[model]?.contextTokens ?? null, attempted: t.length, succeeded: okT.length, errorRate: Number((1 - okT.length / Math.max(1, t.length)).toFixed(3)),
    latencyP50Ms: lat[Math.floor(lat.length / 2)] ?? null, latencyMaxMs: lat.at(-1) ?? null, tokens, weightedUnits: w ? Math.ceil(tokens * w) : null,
    scores: Object.fromEntries(Object.entries(cat).map(([k, v]) => [k, Number((v.reduce((a, b) => a + b, 0) / v.length).toFixed(3))])), identityMismatches: t.filter((x) => x.identityMismatch).length,
    streamReportsUsage: row.tasks.stream?.usageInStream ?? null });
  const core = ['structured', 'math', 'coding', 'roof-reasoning', 'extraction'].map((k) => row.scores[k] ?? 0); row.coreScore = Number((core.reduce((a, b) => a + b, 0) / core.length).toFixed(3));
  row.scorePer100kUnits = row.weightedUnits ? Number((row.coreScore / (row.weightedUnits / 100000)).toFixed(3)) : null;
}
const summary = { schemaVersion: 1, generatedAt: new Date().toISOString(), base: BASE, policy: { freeOnly: true, rpm: RPM, concurrency: CONCURRENCY }, requests, stopped,
  accounting: { tokens_used_before: before.subscription.tokens_used, tokens_used_after: after.subscription.tokens_used, tokens_remaining_after: after.subscription.tokens_remaining, token_limit: after.subscription.token_limit, expires_at_utc: after.subscription.expires_at_utc,
    balance_usd_before: before.balance.balance_usd, balance_usd_after: after.balance.balance_usd, wallet_spent_usd: Number((before.balance.balance_usd - after.balance.balance_usd).toFixed(6)),
    weighted_units_by_formula: Object.values(results).reduce((s, r) => s + (r.weightedUnits || 0), 0) }, models: results };
fs.writeFileSync(path.join(OUT, 'model-registry.json'), JSON.stringify(summary, null, 1));
console.log(JSON.stringify({ event: 'done', requests, stopped, ...summary.accounting }));
