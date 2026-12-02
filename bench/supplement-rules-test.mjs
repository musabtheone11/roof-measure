// Supplement rules (supplement.js): carrier lines vs the measured roof -> S lines with reasons. Made-up inputs only.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const store = new Map();
const ctx = vm.createContext({ localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
for (const f of ['estimate-reader.js', 'supplement.js']) vm.runInContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx);
const plain = (x) => JSON.parse(JSON.stringify(x));
// price list stand-in: the app passes xmListPrice; here a fixed table on the carrier's list
const LIST = { sealant: 0.87, renail: 0.36, mb_rem: 71.96, mb: 537.11, drip: 3.34, starter: 2.11, paint_jack: 39.0, tape: 0.37, haul: 201.0 };
const price = (key, list) => (LIST[key] != null ? { price: LIST[key], from: list, fallback: false } : { price: null, from: null, fallback: false });
const L = (n, description, quantity, unit, unitPrice, extra = {}) => ({ n, description, quantity, unit, unitPrice, tax: 0, op: 0, rcv: +(quantity * unitPrice).toFixed(2), deprec: 0, acv: +(quantity * unitPrice).toFixed(2), custom: false, ...extra });
const carrierOf = (lines, meta = {}) => ({ meta: { priceList: 'FLJA8X_OCT26', hasOP: false, rcv: 10000, ...meta }, areas: [{ name: 'House Roof', lines }] });
const base = [
  L(1, 'Tear off, haul and dispose of comp. shingles - 3 tab', 13.45, 'SQ', 80.02),
  L(2, 'Asphalt starter - universal starter course', 149, 'LF', 2.11),
  L(3, '3 tab - 25 yr. - comp. shingle roofing - w/out felt', 14.33, 'SQ', 274.19),
  L(4, 'Roofing felt - 30 lb.', 13.45, 'SQ', 49.17),
  L(5, 'Drip edge', 120, 'LF', 3.34),
  L(6, 'Flashing - pipe jack - lead', 3, 'EA', 94.02),
  L(7, 'Hip / Ridge cap - cut from 3 tab - composition shingles', 99.07, 'LF', 5.38),
  L(8, 'Water barrier joint taping - Mod. bitumen - 4" seam tape', 1345.22, 'SF', 0.37),
  L(9, 'Haul debris - per pickup truck load - including dump fees', 1, 'EA', 201),
];
const meas = { SQ: 13.4522, area: 1345.22, flat: 0, eaves: 100, rakes: 49, hips: 80.9, ridges: 18.17, valleys: 0, step: 0, wall: 0, recWaste: 10, yearBuilt: 1985 };
const run = (lines, m = meas, opts = {}) => plain(ctx.supFind(carrierOf(lines, opts.meta), m, { price, ...opts }));
const byKey = (r, key) => r.sLines.filter((s) => s.key === key);

// waste: hip roof (hips 80.9 > half of hips + ridges + rakes) -> 15%; 13.45 x 1.15 = 15.47 -> 15.67 SQ; less 14.33 = 1.34 SQ
let r = run(base);
let w = byKey(r, 'shingle_waste');
assert.equal(w.length, 1); assert.equal(w[0].quantity, 1.34); assert.equal(w[0].unitPrice, 274.19); assert.equal(w[0].priceSource, 'carrier');
assert.match(w[0].description, /\(additional waste to 15%, hip roof\)$/);
assert.match(w[0].reason, /14\.33 SQ/); assert.match(w[0].reason, /15\.67 SQ/);
// drip edge short: 149 measured vs 120 -> 29 LF at the carrier's price
let d = byKey(r, 'drip'); assert.equal(d.length, 1); assert.equal(d[0].quantity, 29); assert.equal(d[0].unitPrice, 3.34); assert.equal(d[0].priceSource, 'carrier');
// roofing cement at drip edge, absent -> the drip edge length after the supplement (149 LF), FBC R905.2.8.5
let s = byKey(r, 'sealant'); assert.equal(s.length, 1); assert.equal(s[0].quantity, 149); assert.match(s[0].reason, /R905\.2\.8\.5/); assert.equal(s[0].priceSource, 'list');
// re-nailing, house from 1985 -> ordinance and law, measured area
let n = byKey(r, 'renail'); assert.equal(n.length, 1); assert.equal(n[0].section, 'ol'); assert.equal(n[0].quantity, 1345.22); assert.match(n[0].reason, /706\.7\.1/);
assert.equal(run(base, { ...meas, yearBuilt: 2005 }).sLines.filter((x) => x.key === 'renail').length, 0);
// prime & paint the 3 pipe jacks the carrier replaces
let pj = byKey(r, 'paint_jack'); assert.equal(pj.length, 1); assert.equal(pj[0].quantity, 3);
// starter equal to measured (149 = 100 + 49): no duplicate S line
assert.equal(byKey(r, 'starter').length, 0);
// no S line repeats a carrier line at the same quantity
assert.equal(r.sLines.filter((x) => x.key === 'haul' || x.key === 'tape').length, 0);
// flat section measured but not scoped -> remove + install modified bitumen and re-nail, own area
r = run(base, { ...meas, flat: 611.94 });
const flat = r.sLines.filter((x) => x.area === 'Flat Roof (Low Slope)');
assert.deepEqual(flat.map((x) => [x.key, x.quantity, x.section]), [['mb_rem', 6.12, 'dwelling'], ['mb', 6.12, 'dwelling'], ['renail', 611.94, 'ol']]);
// shingles in SF: no S line from a converted guess, listed to check by hand
const sf = base.map((l) => (l.n === 3 ? { ...l, quantity: 1433, unit: 'SF' } : l));
r = run(sf); assert.equal(byKey(r, 'shingle_waste').length, 0); assert.ok(r.handCheck.some((h) => /shingle/i.test(h.description)));
// carrier already pays O&P on a roof-only job: op stays false (one trade), carrier amounts untouched
r = run(base.map((l) => ({ ...l, op: 1 })), meas, { meta: { hasOP: true } });
assert.equal(r.op, false); assert.deepEqual(r.trades, ['roofing']);
// trades: roofing + drywall + painting -> O&P; roofing + demolition + permits -> no O&P
assert.deepEqual(plain(ctx.supTrades([{ description: 'Drip edge' }, { description: '1/2" drywall - hung, taped, ready for texture' }, { description: 'Paint the walls - one coat' }])), ['roofing', 'drywall', 'painting']);
assert.deepEqual(plain(ctx.supTrades([{ description: 'Drip edge' }, { description: 'Tear off, haul and dispose of comp. shingles' }, { description: 'Taxes, insurance, permits & fees' }, { description: 'Final cleaning - construction - Residential' }])), ['roofing']);
assert.equal(run([...base, L(10, '1/2" drywall - hung, taped, ready for texture', 50, 'SF', 3.54), L(11, 'Paint the walls - one coat', 50, 'SF', 0.78)]).op, true);
assert.equal(run(base, meas, { opOverride: true }).op, true);
// ---- Task 6: typed contractor prices, the packet for Claude, Claude's items back
ctx.supSetPrice('Prime & paint roof vent', 'EA', 40);
assert.equal(ctx.supPrice('  prime & paint ROOF vent ', 'EA'), 40);
assert.equal(ctx.supPrice('Prime & paint roof vent', 'LF'), null);
const noList = (key) => ({ price: null, from: null, fallback: false });
ctx.supSetPrice('Prime & paint roof jack', 'EA', 41.5);
r = plain(ctx.supFind(carrierOf(base), meas, { price: noList }));
const pj2 = r.sLines.find((x) => x.key === 'paint_jack'); assert.equal(pj2.unitPrice, 41.5); assert.equal(pj2.priceSource, 'typed');
assert.equal(r.sLines.find((x) => x.key === 'sealant').priceSource, null);   // no list price and nothing typed: listed, never invented
store.set('rm.companycam', 'cc-secret-token-xyz');
const job = { address: '1 Fixture Lane, Testville, FL 30000', project: { id: '22', name: 'Example job' }, carrier: carrierOf(base), measured: meas, sup: plain(ctx.supFind(carrierOf(base), meas, { price })) };
const packet = ctx.supPacket(job);
assert.match(packet, /9 carrier lines/); assert.match(packet, /CompanyCam project 22/); assert.match(packet, /diversity-supplement/);
assert.ok(!packet.includes('cc-secret-token-xyz'), 'token in the packet');
assert.match(ctx.supClaudeURL('short packet'), /^https:\/\/claude\.ai\/new\?q=short%20packet$/);
assert.equal(ctx.supClaudeURL('x'.repeat(7001)), 'https://claude.ai/new');
const imp = plain(ctx.supImportClaude('```json\n[{"description":"Antimicrobial agent - ceiling cavity","quantity":120,"unit":"SF","area":"Bedroom 1","reason":"Photo 3 shows staining over the bed.","photoIds":["p3"]},{"description":"Paint ceiling","quantity":120,"unit":"SF","area":"Bedroom 1"}]\n```'));
assert.equal(imp.items.length, 1); assert.equal(imp.errors.length, 1);
assert.deepEqual([imp.items[0].area, imp.items[0].section, imp.items[0].key, imp.items[0].photoIds[0]], ['Bedroom 1', 'dwelling', 'claude', 'p3']);
assert.equal(plain(ctx.supImportClaude('not json')).errors.length, 1);
// ---- final review fixes
// I1: a unit that is not a plain two-letter Xactimate unit is refused (it is printed into the page)
const evil = plain(ctx.supImportClaude(JSON.stringify([{ description: 'Paint ceiling', quantity: 10, unit: '<img src=x onerror=alert(1)>', area: 'Bedroom 1', reason: 'Photo p1.' }])));
assert.equal(evil.items.length, 0); assert.equal(evil.errors.length, 1);
// I5: Claude's own price is never used; the carrier's line with the same description, then the price list, then a typed price
const C5 = carrierOf(base);
const imp5 = plain(ctx.supImportClaude(JSON.stringify([
  { description: 'Drip edge', quantity: 10, unit: 'LF', area: 'House Roof', reason: 'Photo p1 shows the bent edge.', unitPrice: 999999 },
  { description: 'Apply roofing sealant/cement - per LF', quantity: 5, unit: 'LF', area: 'House Roof', reason: 'Photo p2.' },
  { description: 'Mystery item', quantity: 1, unit: 'EA', area: 'House Roof', reason: 'Photo p3.', unitPrice: 999999 }]), { carrier: C5, price }));
assert.deepEqual(imp5.items.map((i) => [i.unitPrice, i.priceSource]), [[3.34, 'carrier'], [0.87, 'list'], [null, null]]);
// I3: Claude's interior items count as trades for the O&P rule
const ex3 = [{ description: '1/2" drywall - hung, taped, ready for texture', quantity: 50, unit: 'SF' }, { description: 'Paint the walls - one coat', quantity: 50, unit: 'SF' }];
assert.equal(plain(ctx.supFind(carrierOf(base), meas, { price, extra: ex3 })).op, true);
// M4: a null item in Claude's reply is reported, not thrown
assert.equal(plain(ctx.supImportClaude('[null]')).errors.length, 1);
console.log('supplement rules: waste, edges, cement, re-nail, flat, jacks, no duplicates, unit mismatch, carrier O&P, trades');
