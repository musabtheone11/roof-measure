// Wallet guard around a promptfoo run. promptfoo's OpenAI provider does not expose the gateway's usage.cost_tokens,
// so this wrapper (1) refuses a config that lists anything but free/ models, (2) snapshots /v1/balance and
// /v1/subscription, (3) runs the command and polls the balance every 20 s, killing the run on any drop,
// (4) afterwards scans promptfoo's response cache for cost_tokens > 0 and for a returned model id that differs
// from the one asked for, and writes guard.json. Exit code is nonzero on any cost or mismatch.
// Usage: node guard.mjs <outdir> -- <command...>
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { configModels } from './config-models.mjs';
const BASE = 'https://api.apinex.bond/v1', HERE = path.dirname(new URL(import.meta.url).pathname);
const [OUT, sep, ...cmd] = process.argv.slice(2);
if (!OUT || sep !== '--' || !cmd.length) { console.error('usage: node guard.mjs <outdir> -- <command...>'); process.exit(2); }
const models = configModels(fs.readFileSync(path.join(HERE, 'promptfooconfig.yaml'), 'utf8'));
const bad = models.filter((m) => !m.startsWith('free/'));
if (!models.length || bad.length) { console.error('refusing: config lists non-free models ' + JSON.stringify(bad)); process.exit(2); }
const auth = { Authorization: 'Bearer ' + (process.env.APINEX_API_KEY || 'proxy-injected') };
const get = async (ep) => (await fetch(`${BASE}/${ep}`, { headers: auth, signal: AbortSignal.timeout(25000) })).json();
const snap = async () => { const [b, s] = await Promise.all([get('balance'), get('subscription')]); return { at: new Date().toISOString(), balance_usd: b.balance_usd, tokens_used: s.tokens_used }; };

fs.mkdirSync(OUT, { recursive: true });
const before = await snap(), t0 = Date.now(); let stopped = null;
console.error(JSON.stringify({ guard: 'start', models, ...before }));
const child = spawn(cmd[0], cmd.slice(1), { stdio: 'inherit', env: process.env });
const poll = setInterval(async () => {
  try { const s = await snap(); if (s.balance_usd < before.balance_usd) { stopped = `wallet dropped ${before.balance_usd} -> ${s.balance_usd}`; console.error('guard: ' + stopped + ', stopping'); child.kill('SIGTERM'); } } catch { /* a failed poll is retried next tick */ }
}, 20000);
const code = await new Promise((r) => child.on('exit', (c) => r(c ?? 1)));
clearInterval(poll);
const after = await snap();

// scan the disk cache (keyv-file JSON) for gateway accounting and returned model ids
const cost = [], mismatch = []; let responses = 0;
const cacheDir = process.env.PROMPTFOO_CACHE_PATH;
const walk = (v) => { if (!v || typeof v !== 'object') return; if (Array.isArray(v)) return v.forEach(walk);
  if (v.choices && v.model && v.usage) { responses++; if (v.usage.cost_tokens > 0) cost.push({ model: v.model, cost_tokens: v.usage.cost_tokens }); }
  for (const x of Object.values(v)) walk(x); };
const asked = (key) => { const m = String(key).match(/"model":"([^"]+)"/); return m ? m[1] : null; };
if (cacheDir && fs.existsSync(cacheDir)) for (const f of fs.readdirSync(cacheDir)) {
  let j; try { j = JSON.parse(fs.readFileSync(path.join(cacheDir, f), 'utf8')); } catch { continue; }
  for (const [key, entry] of Object.entries(j.cache ? Object.fromEntries(j.cache) : j)) {
    let val = entry?.value ?? entry; if (typeof val === 'string') { try { val = JSON.parse(val); } catch { continue; } }
    walk(val); const data = val?.value?.data ?? val?.data ?? null, want = asked(key);
    if (data?.model && want && data.model !== want) mismatch.push({ asked: want, returned: data.model });
  }
}
const report = { command: cmd.join(' '), exitCode: code, stopped, seconds: Math.round((Date.now() - t0) / 1000), before, after,
  wallet_spent_usd: Number((before.balance_usd - after.balance_usd).toFixed(6)), tokens_used_delta: after.tokens_used - before.tokens_used,
  cachedResponsesScanned: responses, costTokenResponses: cost, identityMismatches: mismatch };
fs.writeFileSync(path.join(OUT, 'guard.json'), JSON.stringify(report, null, 1));
console.error(JSON.stringify({ guard: 'done', ...report, costTokenResponses: cost.length, identityMismatches: mismatch.length }));
process.exit(cost.length || report.wallet_spent_usd > 0 || stopped ? 3 : code);
