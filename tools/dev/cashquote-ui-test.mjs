// The cash Roof Replacement Proposal in the real app (offline map, illustrative gable job, made-up customer and prices).
// Checks: the Cash path opens the proposal panel (no other page or platform); no price means no proposal; the PDF has
// the template's seven pages in order with the measured squares, the typed price and the 50/50 schedule; words never
// overlap; the rep and price are remembered; the panel fits a phone screen.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { start } from './serve.mjs';
import { installOfflineMap } from './offline-map.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const { cqQuote } = createRequire(import.meta.url)('../../cashquote.js');
const out = path.resolve('.devcache/cashquote-ui-test'); fs.mkdirSync(out, { recursive: true });
const job = JSON.parse(fs.readFileSync(new URL('../../examples/gable-control.json', import.meta.url), 'utf8'));
const run = (cmd, args) => execFileSync(cmd, args, { maxBuffer: 64 << 20 }).toString();
const port = 8197; const srv = await start(port, {}); const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } }); await ctx.addInitScript(installOfflineMap);
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  const popups = []; ctx.on('page', (pg) => { if (pg !== p) popups.push(pg.url()); });
  await p.goto(`http://localhost:${port}/`); await p.evaluate(() => { initMap(); const n = document.getElementById('nokey'); if (n) n.hidden = true; });
  await p.evaluate((d) => { restore(d); state.address = '1 Fixture Lane, Testville, FL 30000'; }, job); await p.waitForFunction((n) => state.facets.length === n, job.facets.length, { timeout: 30000 });
  // the Cash path opens the proposal panel in this page
  await p.click('#pathCash');
  assert.equal(await p.evaluate(() => document.getElementById('panelCash').open), true);
  assert.deepEqual(popups, [], 'the cash path opened another page');
  await p.waitForFunction(() => /SQ measured/.test(document.getElementById('cqSummary').textContent));
  // no price typed: refused, nothing saved
  await p.evaluate(() => { window.jspdf.jsPDF.API.save = function () { const u = new Uint8Array(this.output('arraybuffer')); let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); window.__cq = btoa(s); window.__cqName = arguments[0]; return this; }; });
  await p.fill('#cq_for', 'Pat Example'); await p.fill('#cq_rep', 'Sam Sample');
  await p.click('#cqPDF'); await p.waitForFunction(() => /Type the price/.test(document.getElementById('cqMsg').textContent));
  assert.equal(await p.evaluate(() => window.__cq || null), null);
  // typed price per installed square + extras; counts
  await p.fill('#cq_inspected', '2026-11-05'); await p.fill('#cq_date', '2026-11-30');
  await p.fill('#cq_pipes', '3'); await p.check('#cq_chimney'); await p.fill('#cq_box', '1'); await p.fill('#cq_waste', '10');
  await p.fill('#cq_perSq', '550'); await p.fill('#cq_extras', '400');
  const t = await p.evaluate(() => JSON.parse(JSON.stringify(computeTotals())));
  const q = cqQuote(t, { waste: 10, perSquare: 550, extras: 400, pipes: 3, chimney: true, boxVents: 1, product: 'oc-duration', existing: 'lam' });
  const usd = (x) => '$' + x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  assert.match(await p.textContent('#cqSummary'), new RegExp('All-in price \\' + usd(q.price.total).replace(/\./g, '\\.')));
  await p.click('#cqPDF'); await p.waitForFunction(() => window.__cq, null, { timeout: 60000 });
  assert.equal(await p.evaluate(() => window.__cqName), '2026-11-30 - 1 Fixture Lane - Roof Replacement Proposal.pdf');
  const f = path.join(out, 'proposal.pdf'); fs.writeFileSync(f, Buffer.from(await p.evaluate(() => window.__cq), 'base64'));
  const pages = +/Pages:\s+(\d+)/.exec(run('pdfinfo', [f]))[1]; assert.equal(pages, 7);
  const pg = (i) => run('pdftotext', ['-layout', '-f', String(i), '-l', String(i), f, '-']);
  const flat = (s) => s.replace(/\s+/g, ' ');
  // the template's pages in order
  const titles = ['ROOF REPLACEMENT PROPOSAL', 'Your Roof, Done Right', 'Roof Measurements', 'Your Roof Replacement Option', 'Pay Monthly With Financing', 'Scope of Work and Materials', 'Warranty, Next Steps and Acceptance'];
  titles.forEach((tt, i) => assert.match(flat(pg(i + 1)), new RegExp(tt.replace(/[,]/g, ','), 'i'), 'page ' + (i + 1)));
  const p1 = flat(pg(1)); assert.match(p1, /1 Fixture Lane/); assert.match(p1, /Pat Example/); assert.match(p1, /Sam Sample, Sales .*Representative/);   // wraps under the name, as in the template assert.match(p1, /November 30, 2026/); assert.match(p1, /DC-20261130-01/);
  const sq = q.squares.toFixed(2), inst = q.installed.toFixed(2);
  assert.match(flat(pg(2)), new RegExp(`measured at ${sq} squares`)); assert.match(flat(pg(2)), new RegExp(`AT A GLANCE ${sq} ${inst} \\$[\\d,]+\\.\\d{2} 10 yr roof squares measured squares installed with waste`));   // the four tiles
  assert.match(flat(pg(3)), /recorded at the November 5, 2026 inspection/); assert.match(flat(pg(3)), new RegExp(`Installed \\(put-back\\) squares ${inst} SQ`));
  const p4 = flat(pg(4)); const half = usd(q.price.schedule[1].amount).replace(/[$.]/g, '\\$&'), rest = usd(q.price.schedule[2].amount).replace(/[$.]/g, '\\$&');
  assert.match(p4, new RegExp(usd(q.price.total).replace(/[$.]/g, '\\$&')));
  assert.match(p4, /At signing \$0\.00/); assert.match(p4, new RegExp('On material delivery \\(50%\\) ' + half)); assert.match(p4, new RegExp('On completion \\(50%\\) ' + rest));
  assert.match(p4, /3 new lead pipe flashings/); assert.match(p4, /\$85\.00 per 4x8 sheet/);
  assert.match(flat(pg(5)), /app\.gethearth\.com\/partners\/diversity-contracting\/diversity\/apply/);
  assert.match(flat(pg(6)), new RegExp(`Field shingles Owens Corning TruDefinition Duration ${inst} SQ`));
  assert.match(flat(pg(7)), /Owens Corning manufacturer warranty/);
  const all = run('pdftotext', ['-layout', f, '-']); assert.doesNotMatch(all, /undefined|NaN|null|\bDRAFT\b/);
  // no two printed words on top of each other
  for (let i = 1; i <= pages; i++) {
    const ws = [...run('pdftotext', ['-bbox', '-f', String(i), '-l', String(i), f, '-']).matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({ x0: +m[1] + 0.6, y0: +m[2] + 0.6, x1: +m[3] - 0.6, y1: +m[4] - 0.6, s: m[5] }));
    for (let a = 0; a < ws.length; a++) for (let b = a + 1; b < ws.length; b++) { const A = ws[a], B = ws[b]; assert.ok(!(A.x0 < B.x1 && B.x0 < A.x1 && A.y0 < B.y1 && B.y0 < A.y1), `page ${i}: "${A.s}" overlaps "${B.s}"`); }
  }
  // each page image is a whole letter page: same pixels per inch across and down (no stretched, squeezed text)
  for (const m of run('pdfimages', ['-list', f]).matchAll(/^\s*\d+\s+\d+\s+image\s+\d+\s+\d+\s+\S+\s+\d+\s+\d+\s+\S+\s+\S+\s+\d+\s+\d+\s+(\d+)\s+(\d+)/gm)) assert.ok(Math.abs(+m[1] - +m[2]) <= 2, `page image stretched: ${m[1]} x ${m[2]} ppi`);
  run('pdftoppm', ['-r', '50', '-png', f, path.join(out, 'page')]);
  // the rep and price per square come back after a reload; the customer does not
  await p.reload(); await p.evaluate(() => { initMap(); const n = document.getElementById('nokey'); if (n) n.hidden = true; });
  await p.evaluate((d) => { restore(d); }, job); await p.click('#pathCash');
  assert.equal(await p.inputValue('#cq_rep'), 'Sam Sample'); assert.equal(await p.inputValue('#cq_perSq'), '550'); assert.notEqual(await p.inputValue('#cq_for'), 'Pat Example');   // the customer is not stored (the job's own name may fill it)
  // phone width: the panel's fields stay on screen
  await p.setViewportSize({ width: 390, height: 844 });
  const off = await p.evaluate(() => [...document.querySelectorAll('#panelCash input, #panelCash select, #panelCash button')].filter((x) => { const r = x.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > innerWidth + 1); }).map((x) => x.id));
  assert.deepEqual(off, []);
  assert.deepEqual(errors, []);
  console.log(`cash quote UI: Cash opens the in-app proposal, no price no proposal, 7 template pages, ${sq} SQ / ${inst} installed, ${usd(q.price.total)} split 0/50/50, no overlapping words, rep and price remembered, phone width`);
} finally { await browser.close(); srv.close(); }
