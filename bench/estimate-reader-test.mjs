// The Xactimate estimate reader shared by the price agent and the app's supplement path (estimate-reader.js):
// a made-up carrier estimate (tools/dev/fixtures/carrier-estimate-sample.txt) read into areas, lines and claim fields.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../estimate-reader.js', import.meta.url), 'utf8'), ctx);
const R = ctx.EstimateReader;
assert.ok(R && typeof R.readCarrierEstimate === 'function', 'EstimateReader.readCarrierEstimate is missing');
const text = fs.readFileSync(new URL('../tools/dev/fixtures/carrier-estimate-sample.txt', import.meta.url), 'utf8');
const C = JSON.parse(JSON.stringify(R.readCarrierEstimate(text)));   // plain objects (the vm context has its own Array)
assert.deepEqual(C.areas.map((a) => a.name), ['House Roof', 'Flat Roof']);
assert.deepEqual(C.areas.map((a) => a.lines.map((l) => l.n)), [[1, 2, 3, 4, 5, 6], [7, 8]]);
const l3 = C.areas[0].lines[2];
assert.equal(l3.description, '3 tab - 25 yr. - comp. shingle roofing - w/out felt');
assert.deepEqual([l3.quantity, l3.unit, l3.unitPrice, l3.tax, l3.op, l3.rcv, l3.deprec, l3.acv], [14.33, 'SQ', 274.19, 132.15, 812.26, 4873.55, 881.01, 3992.54]);
assert.equal(C.meta.priceList, 'FLJA8X_OCT26');
assert.equal(C.meta.claim, 'TEST-12345');
// the carrier is the heading above Insured:, never a word in a line item ("universal starter course")
assert.equal(C.meta.carrier, 'Sample Mutual Insurance Company');
assert.equal(C.meta.insured, 'Pat Example');
assert.equal(C.meta.policy, 'POL-0000');
assert.equal(C.meta.dateOfLoss, '2026-03-16');
assert.equal(C.meta.estimateDate, '2026-10-01');
assert.equal(C.meta.deductible, 2500);
assert.equal(C.meta.rcv, 9584.27);
assert.equal(C.meta.hasOP, true);
// the price agent's API is unchanged
assert.equal(R.parsePriceList('FLJA8X_02MAY26').month, '2026-05');
assert.equal(R.extractEstimate(text).lines.length, 8);
// the reconciliation check: the lines read add up to the carrier's printed total, to the cent
assert.deepEqual(C.meta.rcvCheck, { ok: true, linesRcv: 9584.27, printed: 9584.27 });
// a line the reader cannot close (its total off by a dollar) is not read; the check says so instead of trusting the RCV
const bad = JSON.parse(JSON.stringify(R.readCarrierEstimate(text.replace('813.91', '814.91'))));
assert.equal(bad.meta.rcvCheck.ok, false); assert.equal(bad.meta.rcvCheck.printed, 9584.27); assert.equal(bad.meta.rcvCheck.linesRcv, 8770.36);
// no carrier total printed at all: nothing to reconcile against
const none = JSON.parse(JSON.stringify(R.readCarrierEstimate(text.split('Line Item Totals')[0])));
assert.equal(none.meta.rcvCheck.ok, false); assert.equal(none.meta.rcvCheck.printed, null);
// the carrier's own measurement line under an area heading is kept for the supplement
assert.match(C.areas[0].stat || '', /^1345\.22 Surface Area\s+149\.00 Total Perimeter Length\s+13\.45 Number of Squares$/);
assert.equal(C.areas[1].stat, null);
console.log('estimate reader: 2 areas, 8 lines, claim fields, deductible and carrier RCV read from a made-up estimate');
