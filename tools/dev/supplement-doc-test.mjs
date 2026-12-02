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
  const flat = all.replace(/\s+/g, ' ');   // reasons wrap inside the description column
  assert.match(flat, /29\.00 LF more/); assert.match(flat, /primed and painted to match the roof/);
  // carrier lines at the carrier's numbers
  // the carrier's line at the carrier's numbers; a long description may wrap to a second line, as in the reference
  assert.match(all, /3 tab - 25 yr\. - comp\. shingle roofing -[^\n]*14\.33 SQ\s+274\.19\s+132\.15\s+812\.26\s+4,873\.55\s+\(881\.01\)\s+3,992\.54/);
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
    // two amounts side by side on one line keep a visible gap (the totals row ran "1,597.3910,247.25" together)
    const num = ws.filter((w) => /^\(?-?[\d,]+\.\d{2}\)?$/.test(w.s)).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    for (let i = 1; i < num.length; i++) { const a = num[i - 1], b = num[i]; if (Math.abs(a.y0 - b.y0) < 2) assert.ok(b.x0 - a.x1 >= 3, `page ${pg}: "${a.s}" and "${b.s}" run together (${(b.x0 - a.x1).toFixed(1)} pt apart)`); }
  }
  // final review: units escaped (I1), summaries add up to RCV to the cent with a carrier line printed a cent off (I4),
  // no requested amount when the carrier lines read do not add up to the carrier's total (C1)
  const fr = await p.evaluate((text) => {
    const r2 = (x) => Math.round(x * 100) / 100;
    const c1 = EstimateReader.readCarrierEstimate(text);
    const h1 = xmBuildSupplementHTML(c1, { op: false, trades: [], handCheck: [], sLines: [{ key: 'x', area: 'House Roof', section: 'dwelling', description: 'Test item', quantity: 1, unit: '<b>XX</b>', unitPrice: 1, priceSource: 'typed', reason: 'r' }] }).html;
    const c4 = EstimateReader.readCarrierEstimate(text.replace('813.91', '813.92'));
    const t4 = xmBuildSupplementHTML(c4, { op: true, trades: ['roofing', 'drywall'], handCheck: [], sLines: [] }).totals;
    const c0 = EstimateReader.readCarrierEstimate(text.replace('813.91', '814.91'));
    const b0 = xmBuildSupplementHTML(c0, { op: false, trades: [], handCheck: [], sLines: [] });
    return { esc: h1.includes('&lt;b&gt;XX&lt;/b&gt;') && !h1.includes('<b>XX</b>'), sumOk: r2(t4.dw.lit + t4.dw.tax + t4.dw.overhead + t4.dw.profit) === t4.dw.rcv, dw: t4.dw,
      requested: b0.totals.requested, notComputed: /not computed/.test(b0.html), noRequestedFigure: !/Supplement Requested \(RCV\)<\/td><td class="v">\$/.test(b0.html) };
  }, fs.readFileSync(new URL('./fixtures/carrier-estimate-sample.txt', import.meta.url), 'utf8'));
  assert.equal(fr.esc, true, 'unit not escaped');
  assert.equal(fr.sumOk, true, 'summary does not add up to RCV: ' + JSON.stringify(fr.dw));
  assert.equal(fr.requested, null); assert.equal(fr.notComputed, true); assert.equal(fr.noRequestedFigure, true);
  // the company supplement layout (owner's reference, Dec 2026): navy logo and a rule under the company block, "Roof"
  // and "Main Level" headings, the carrier's measurement line under each area, S lines shaded with the reason inside the
  // description column, the bold supplement sentence running into its paragraph, recap grouped by Area
  const lay = await p.evaluate((text) => {
    const c = EstimateReader.readCarrierEstimate(text);
    c.areas.push({ name: 'Bedroom 1', stat: "Height: 8'   333.33 SF Walls   111.00 SF Ceiling", lines: [{ n: 9, description: 'Paint the walls - one coat', quantity: 100, unit: 'SF', unitPrice: 1, tax: 0, op: 0, rcv: 100, deprec: 0, acv: 100 }] });
    c.meta.rcvCheck = { ok: true, printed: c.meta.rcvCheck.printed + 100, linesRcv: c.meta.rcvCheck.linesRcv + 100 };
    const { html } = xmBuildSupplementHTML(c, { op: false, trades: [], handCheck: [], sLines: [{ key: 'x', area: 'House Roof', section: 'dwelling', description: 'Added item', quantity: 1, unit: 'EA', unitPrice: 5, priceSource: 'typed', reason: 'Reason text here.' }] });
    const iRoof = html.indexOf('<div class="sect">Roof</div>'), iMain = html.indexOf('<div class="sect">Main Level</div>'), iBed = html.indexOf('Bedroom 1');
    return { navy: html.includes('assets/logo-navy.png'), rule: /\.xm \.hd2 \{[^}]*border-bottom/.test(html), roofFirst: iRoof >= 0 && iMain > iRoof && iBed > iMain,
      stat: html.includes('1345.22 Surface Area') && html.includes('333.33 SF Walls'), shaded: /<tr class="sl"><td class="sm">S<\/td>/.test(html),
      reasonInDesc: /<tr class="sl sr"><td><\/td><td class="xnote3">Reason text here\.<\/td>/.test(html), recapAreas: html.includes('Area: Roof') && html.includes('Area: Main Level'),
      inline: /<b[^>]*>THIS ESTIMATE IS A SUPPLEMENT TO THE CARRIER'S ESTIMATE DATED 10\/1\/2026\.<\/b> It restates/.test(html) };
  }, fs.readFileSync(new URL('./fixtures/carrier-estimate-sample.txt', import.meta.url), 'utf8'));
  assert.deepEqual(lay, { navy: true, rule: true, roofFirst: true, stat: true, shaded: true, reasonInDesc: true, recapAreas: true, inline: true });
  assert.match(all, /DATED 10\/1\/2026\.\s*It restates every line/);
  console.log(`supplement document: ${pages} pages, S marker on the 3 added lines only, carrier lines at carrier prices, requested $${money(r.totals.requested)} = RCV - carrier RCV, no overlapping words`);
} finally { await browser.close(); srv.close(); }
