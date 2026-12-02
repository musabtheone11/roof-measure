// The three paths and the Supplement panel in the real app (offline map, illustrative gable job, made-up carrier PDF,
// CompanyCam faked with page.route). Checks: path buttons open their panels and fit a phone screen; a carrier PDF read
// before any roof shows its lines and waits for the roof; S lines appear once the roof is measured; CompanyCam photos
// show, and a refused token gives a plain message while the rest still works; Claude's items are added and a price
// typed for one is kept after a reload; the supplement PDF carries the reconciliation.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { start } from './serve.mjs';
import { installOfflineMap } from './offline-map.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = path.resolve('.devcache/supplement-ui-test'); fs.mkdirSync(out, { recursive: true });
const job = JSON.parse(fs.readFileSync(new URL('../../examples/gable-control.json', import.meta.url), 'utf8'));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const port = 8196; const srv = await start(port, {}); const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
try {
  // the made-up carrier estimate as a PDF
  const fx = await browser.newPage(); await fx.goto(`http://localhost:${port}/tools/dev/fixtures/carrier-estimate-sample.html`);
  const carrierPdf = path.join(out, 'carrier.pdf'); fs.writeFileSync(carrierPdf, await fx.pdf({ format: 'Letter' })); await fx.close();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } }); await ctx.addInitScript(installOfflineMap);
  let cc = 'ok';
  await ctx.route('https://api.companycam.com/**', (route) => {
    const u = new URL(route.request().url());
    if (cc === '401') return route.fulfill({ status: 401, contentType: 'application/json', body: '{"errors":["unauthorized"]}' });
    if (u.pathname === '/v2/projects') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 22, name: 'Example job', address: { street_address_1: '1 Fixture Lane', city: 'Testville', state: 'FL' } }]) });
    if (u.pathname === '/v2/projects/22/photos') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([1, 2, 3].map((i) => ({ id: 'p' + i, captured_at: 1790000000, uris: [{ type: 'thumbnail', uri: `https://img.example/p${i}.png` }, { type: 'web', uri: `https://img.example/p${i}.png` }] }))) });
    return route.fulfill({ status: 404, body: '' });
  });
  await ctx.route('https://img.example/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`http://localhost:${port}/`); await p.evaluate(() => { initMap(); const n = document.getElementById('nokey'); if (n) n.hidden = true; });
  // three paths; Supplement opens its panel, Insurance opens the estimate panel even inside Advanced tools
  await p.click('#pathInsurance'); assert.equal(await p.evaluate(() => document.getElementById('panelXm').open && document.getElementById('advancedTools').open), true);
  await p.click('#pathSupplement'); assert.equal(await p.evaluate(() => document.getElementById('panelSup').open), true);
  // carrier PDF before any roof: its lines show, the comparison waits
  await p.setInputFiles('#supFile', carrierPdf);
  await p.waitForFunction(() => /TEST-12345/.test(document.getElementById('supCarrier').textContent), null, { timeout: 30000 });
  assert.match(await p.textContent('#supCarrier'), /8 lines/);
  assert.match(await p.textContent('#supStatus'), /Measure the roof to compare/);
  // measure (restore the illustrative job): S lines appear
  await p.evaluate((d) => { restore(d); state.address = '1 Fixture Lane, Testville, FL 30000'; }, job); await p.waitForFunction((n) => state.facets.length === n, job.facets.length, { timeout: 30000 });
  await p.waitForFunction(() => document.querySelectorAll('#supLines tr.sline').length > 0, null, { timeout: 30000 });
  // final review I2: a removed line stays removed when the roof changes the number of lines found
  await p.evaluate(() => { permit.data = Object.assign({}, permit.data, { yearBuilt: 1985 }); recompute(); });
  const firstRemoved = await p.evaluate(() => { const rows = [...document.querySelectorAll('#supLines tr.sline')]; const ri = rows.findIndex((t) => /Re-nailing/.test(t.textContent)); const tr = rows.slice(ri + 1).reverse().find((t) => !/Re-nailing/.test(t.textContent)) || rows[rows.length - 1]; const d = tr.querySelector('b').textContent; tr.querySelector('button[data-remove]').click(); return d; });
  await p.evaluate(() => { permit.data = Object.assign({}, permit.data, { yearBuilt: 2010 }); recompute(); });
  assert.ok(!(await p.textContent('#supLines')).includes(firstRemoved), 'a removed line came back when the re-nail line dropped out: ' + firstRemoved);
  await p.evaluate(() => { permit.data = Object.assign({}, permit.data, { yearBuilt: 1985 }); recompute(); });
  assert.ok(!(await p.textContent('#supLines')).includes(firstRemoved), 'a removed line came back: ' + firstRemoved);
  assert.ok(await p.evaluate(() => /Re-nailing/.test(document.getElementById('supLines').textContent)), 'the re-nail line should be back for a 1985 house');
  // CompanyCam: token saved, project found, 3 photos
  await p.fill('#supCCToken', 'cc-ui-test-token'); await p.click('#supCCSave');
  await p.waitForFunction(() => document.querySelectorAll('#supPhotos img').length === 3, null, { timeout: 15000 });
  assert.match(await p.textContent('#supCCMsg'), /Example job/);
  // refused token: plain message, S lines still there
  cc = '401'; await p.click('#supCCSave');
  await p.waitForFunction(() => /did not accept the token/.test(document.getElementById('supCCMsg').textContent), null, { timeout: 15000 });
  assert.ok(await p.evaluate(() => document.querySelectorAll('#supLines tr.sline').length > 0));
  assert.ok(!(await p.textContent('#panelSup')).includes('cc-ui-test-token'));
  // Claude's items: one valid, one without a reason
  await p.fill('#supClaudeIn', JSON.stringify([{ description: 'Antimicrobial agent - ceiling cavity', quantity: 120, unit: 'SF', area: 'Bedroom 1', reason: 'Photo p2 shows staining over the bed.', photoIds: ['p2'] }, { description: 'Paint ceiling', quantity: 120, unit: 'SF', area: 'Bedroom 1' }]));
  await p.click('#supClaudeAdd');
  assert.match(await p.textContent('#supLines'), /Antimicrobial agent - ceiling cavity/);
  assert.match(await p.textContent('#supClaudeMsg'), /1 item added.*1 left out/s);
  // its price is typed once and kept after a reload
  const inp = p.locator('#supLines tr.sline', { hasText: 'Antimicrobial agent' }).locator('input[data-price]');
  await inp.fill('0.45'); await inp.dispatchEvent('change');
  // H2: a new carrier PDF starts a new job; Claude's items from the previous one are gone
  await p.setInputFiles('#supFile', carrierPdf);
  await p.waitForFunction(() => !/Antimicrobial/.test(document.getElementById('supLines').textContent), null, { timeout: 30000 });
  await p.reload(); await p.evaluate(() => { initMap(); const n = document.getElementById('nokey'); if (n) n.hidden = true; });
  assert.equal(await p.evaluate(() => supPrice('Antimicrobial agent - ceiling cavity', 'SF')), 0.45);
  // the supplement PDF (captured instead of saved)
  await p.evaluate((d) => { restore(d); state.address = '1 Fixture Lane, Testville, FL 30000'; }, job); await p.waitForFunction((n) => state.facets.length === n, job.facets.length, { timeout: 30000 });
  await p.click('#pathSupplement'); await p.setInputFiles('#supFile', carrierPdf);
  await p.waitForFunction(() => document.querySelectorAll('#supLines tr.sline').length > 0, null, { timeout: 30000 });
  await p.evaluate(() => { window.jspdf.jsPDF.API.save = function () { const u = new Uint8Array(this.output('arraybuffer')); let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); window.__supPdf = btoa(s); return this; }; });
  await p.click('#supPDF'); await p.waitForFunction(() => window.__supPdf, null, { timeout: 60000 });
  const f = path.join(out, 'supplement.pdf'); fs.writeFileSync(f, Buffer.from(await p.evaluate(() => window.__supPdf), 'base64'));
  assert.match(execFileSync('pdftotext', ['-layout', f, '-']).toString(), /Supplement Reconciliation/);
  // the three path buttons fit a phone screen
  await p.setViewportSize({ width: 390, height: 844 });
  const off = await p.evaluate(() => ['pathCash', 'pathInsurance', 'pathSupplement'].filter((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.width < 40 || r.left < 0 || r.right > innerWidth + 1; }));
  assert.deepEqual(off, []);
  assert.deepEqual(errors, []);
  console.log('supplement UI: paths open their panels, carrier PDF read before the roof, S lines after it, CompanyCam photos and refused token, Claude items, typed price kept, supplement PDF, phone width');
} finally { await browser.close(); srv.close(); }
