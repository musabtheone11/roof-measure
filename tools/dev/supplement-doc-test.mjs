// The supplement document (xmBuildSupplementHTML in xactimate.js): a made-up carrier estimate (the text fixture read by
// estimate-reader.js) and the S lines the rules give for the illustrative gable job, printed through the app's own
// htmlToPDF. Checks the company supplement layout: cover wording, S marker only on added lines with their reasons,
// carrier lines at carrier prices, reconciliation to the cent, the contractor-price note, company block on every page,
// and no printed words on top of each other.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { start } from './serve.mjs';
import { installOfflineMap } from './offline-map.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = path.resolve('.devcache/supplement-doc-test'); fs.mkdirSync(out, { recursive: true });
const job = JSON.parse(fs.readFileSync(new URL('../../examples/gable-control.json', import.meta.url), 'utf8'));
const carrierText = fs.readFileSync(new URL('./fixtures/carrier-estimate-sample.txt', import.meta.url), 'utf8');
const run = (cmd, args) => execFileSync(cmd, args, { maxBuffer: 64 << 20 }).toString();
const srv = await start(8197, {}); const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } }); await ctx.addInitScript(installOfflineMap);
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-01T10:00:00'));
  await p.goto('http://localhost:8197/'); await p.evaluate(() => { initMap(); const n = document.getElementById('nokey'); if (n) n.hidden = true; });
  await p.evaluate((d) => restore(d), job); await p.waitForFunction((n) => state.facets.length === n, job.facets.length, { timeout: 30000 });
  const r = await p.evaluate(async (text) => {
    const carrier = EstimateReader.readCarrierEstimate(text);
    // two S lines: one priced from the carrier (more drip edge), one with a typed contractor price
    const drip = carrier.areas[0].lines.find((l) => /Drip edge/.test(l.description));
    const sup = { op: false, trades: ['roofing'], handCheck: [], sLines: [
      { key: 'drip', area: 'House Roof', section: 'dwelling', description: drip.description, quantity: 29, unit: 'LF', unitPrice: drip.unitPrice, priceSource: 'carrier', reason: 'Carrier line 5 allows 120.00 LF; the roof measures 149.00 LF of eaves and rakes, 29.00 LF more.', carrierLine: 5 },
      { key: 'paint_jack', area: 'House Roof', section: 'dwelling', description: 'Prime & paint roof jack', quantity: 2, unit: 'EA', unitPrice: 39, priceSource: 'typed', reason: 'The carrier installs 2 new pipe jacks (line 6). They are primed and painted to match the roof.' },
      { key: 'renail', area: 'House Roof', section: 'ol', description: 'Re-nailing of roof sheathing - complete re-nail', quantity: 1345.22, unit: 'SF', unitPrice: 0.36, priceSource: 'list', reason: 'FBC Existing Building 706.7.1 requires the roof deck to be re-nailed.' },
    ] };
    const { html, totals } = xmBuildSupplementHTML(carrier, sup);
    const pdf = await htmlToPDF(html, 'Supplement'); const u = new Uint8Array(pdf.output('arraybuffer')); let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
    return { b64: btoa(s), totals, carrierRcv: carrier.meta.rcv };
  }, carrierText);
  assert.deepEqual(errors, []);
  const f = path.join(out, 'supplement.pdf'); fs.writeFileSync(f, Buffer.from(r.b64, 'base64'));
  const pages = +/Pages:\s+(\d+)/.exec(run('pdfinfo', [f]))[1]; const all = run('pdftotext', ['-layout', f, '-']);
  assert.match(all, /THIS ESTIMATE IS A SUPPLEMENT TO THE CARRIER'S ESTIMATE DATED 10\/1\/2026/);
  assert.match(all, /Carrier Estimate:\s+10\/1\/2026/);
  // S marker before exactly the three added lines, never before a carrier line
  const sRows = all.split('\n').filter((l) => /^\s*S\s+\d+\.\s/.test(l));
  assert.equal(sRows.length, 3, 'S rows: ' + sRows.join(' | '));
  assert.ok(sRows.every((l) => /Drip edge|Prime & paint roof jack|Re-nailing/.test(l)));
  assert.doesNotMatch(all, /^\s*S\s+\d+\.\s+Tear off/m);
  assert.match(all, /29\.00 LF more/); assert.match(all, /primed and painted to match the roof/);
  // carrier lines at the carrier's numbers
  assert.match(all, /3 tab - 25 yr\. - comp\. shingle roofing - w\/out felt\s+14\.33 SQ\s+274\.19\s+132\.15\s+812\.26\s+4,873\.55\s+\(881\.01\)\s+3,992\.54/);
  // reconciliation to the cent
  assert.equal(r.totals.carrierRcv, r.carrierRcv);
  assert.equal(r.totals.requested, Math.round((r.totals.rcv - r.totals.carrierRcv) * 100) / 100);
  assert.match(all, /Supplement Reconciliation/);
  const money = (x) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  assert.ok(all.includes('$' + money(r.totals.requested)), 'requested amount not printed');
  assert.match(all, /Lines marked S that are not priced in the carrier estimate: contractor price, verify against FLJA8X_OCT26\./);
  for (let pg = 1; pg <= pages; pg++) assert.match(run('pdftotext', ['-layout', '-f', String(pg), '-l', String(pg), f, '-']), /Diversity Contracting LLC/, 'page ' + pg + ' has no company block');
  assert.doesNotMatch(all, /\bDRAFT\b|WITHHELD/i);
  // no two printed words on top of each other
  for (let pg = 1; pg <= pages; pg++) {
    const ws = [...run('pdftotext', ['-bbox', '-f', String(pg), '-l', String(pg), f, '-']).matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({ x0: +m[1] + 0.6, y0: +m[2] + 0.6, x1: +m[3] - 0.6, y1: +m[4] - 0.6, s: m[5] }));
    for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) { const a = ws[i], b = ws[j]; assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1), `page ${pg}: "${a.s}" overlaps "${b.s}"`); }
  }
  console.log(`supplement document: ${pages} pages, S marker on the 3 added lines only, carrier lines at carrier prices, requested $${money(r.totals.requested)} = RCV - carrier RCV, no overlapping words`);
} finally { await browser.close(); srv.close(); }
