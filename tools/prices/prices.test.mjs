// Price agent tests on made-up estimate text (no customer documents): node --test tools/prices/prices.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { extractEstimate, extractAll, parsePriceList } from './extract-prices.mjs';
import { uniqueEstimates, buildTable, lookup, matchCheck, appPricesJs, itemKey, canonicalize, materialPerUnit } from './price-table.mjs';

// layout B (description and numbers on one line, wrapped description, a note that must not be joined)
const B = `
                                       Price List:    FLJA8X_SEP26
                                                      Restoration/Service/Remodel
     Date Est. Completed:  9/11/2026 2:57 PM
     DESCRIPTION                                                 QUANTITY UNIT PRICE            TAX         RCV       DEPREC.             ACV
     1. Tear off, haul and dispose of comp. shingles -           26.65 SQ         80.86          0.00    2,154.92          (0.00)      2,154.92
     Laminated
     2. Roofing felt - 30 lb.                                    26.65 SQ         49.17         33.50    1,343.88       (238.97)       1,104.91
     Secondary layer of underlayment.
     3. Water barrier joint taping - Mod. bitumen - 4" seam     2,665.00 SF         0.37         19.99    1,006.04          (0.00)      1,006.04
     tape
     4. R&R Drip edge                                           218.20 LF          3.81         20.31      851.65       (119.54)         732.11
     5. Taxes, insurance, permits & fees (Bid Item)               1.00 EA        350.00          0.00      350.00          (0.00)        350.00
     6. Drip edge                                               100.00 LF          3.34          9.99      343.99          (0.00)        343.99
     7. Step flashing                                            10.00 LF         12.56          1.81      127.41          (0.00)        127.41
                        Material Sales Tax       Laundering Tax (2%)   Manuf. Home Tax (6%)
                             (7.5%)
`;
// layout A (description on its own line, numbers below; with O&P) on a different list
const A = `
              Price List:    FLJA8X_OCT26
                   QUANTITY                               UNIT          TAX          O&P            RCV    AGE/LIFE              DEPREC.               ACV
      1. Remove Laminated - comp. shingle rfg. - w/ felt
                  20.62 SQ             82.72             0.00              0.00          1,705.69              12/30 yrs              (0.00)         1,705.69
      2. Roofing felt - 30 lb.
                  20.62 SQ            49.17            25.92               0.00          1,039.81               0/20 yrs              (0.00)         1,039.81
      3. Drip edge
                 247.56 LF             3.34            24.14             0.00            850.99              12/35 yrs            (291.77)           559.22
      Material Sales Tax (7.5%)
`;
// layout C (REMOVE / REPLACE columns; unit price = remove + replace), a hand-edited price (*) and a misread total
const C = `
     Price List: FLJA8X_SEP26
     DESCRIPTION                                        QTY              REMOVE                 REPLACE                       TAX                TOTAL
     1. R&R Drip edge                            259.83 LF                      0.46                    3.35                  25.33              1,015.28
     2. Laminated - comp. shingle rfg. -          26.33 SQ                      0.00                 293.88                  292.03              8,029.89
     w/out felt
     3. Remove Additional charge for high        19.64 SQ                      7.64                    0.00                   0.00                150.05
     roof (2 stories or greater)
     4. Flashing - pipe jack                      3.00 EA                      0.00                   61.08 *                 4.57                187.81
     5. Step flashing                            44.67 LF                      0.00                   12.56                   7.54                999.99
`;
// no TAX column (the carrier prints tax only in the summary)
const N = `
Price List: FLJA8X_OCT26
DESCRIPTION                                                   QUANTITY      UNIT        RCV    AGE/LIFE
1. Roofing felt - 15 lb.                                       18.21 SQ     41.55     756.63   0/20 yrs
`;

test('layout B: prices, wrapped descriptions, notes left out, tax rate, date, custom lines flagged', () => {
  const { meta, lines } = extractEstimate(B);
  assert.equal(meta.estimateDate, '2026-09-11');
  assert.deepEqual(meta.taxRates, [0.075]);
  assert.equal(lines.length, 7);
  assert.equal(lines[0].description, 'Tear off, haul and dispose of comp. shingles - Laminated');
  assert.equal(lines[1].description, 'Roofing felt - 30 lb.');                       // the note is not part of it
  assert.equal(lines[2].description, 'Water barrier joint taping - Mod. bitumen - 4" seam tape');
  assert.equal(lines[2].unitPrice, 0.37);
  assert.equal(lines[3].priceList, 'FLJA8X_SEP26');
  assert.ok(lines[4].custom, 'bid items carry the estimator\'s own price');
  assert.ok(Math.abs(lines[1].taxPerUnit - 33.50 / 26.65) < 1e-9);
});

test('layout A: description above the numbers, O&P column', () => {
  const { lines } = extractEstimate(A);
  assert.deepEqual(lines.map((l) => [l.description, l.unitPrice, l.layout]), [
    ['Remove Laminated - comp. shingle rfg. - w/ felt', 82.72, 'A'], ['Roofing felt - 30 lb.', 49.17, 'A'], ['Drip edge', 3.34, 'A']]);
});

test('layout C: remove + replace, edited (*) price flagged, a line whose arithmetic does not close is dropped', () => {
  const { lines } = extractEstimate(C);
  assert.equal(lines.length, 4);                                                   // step flashing total is wrong: dropped
  assert.equal(lines[0].unitPrice, 3.81);
  assert.deepEqual(lines[0].parts, { remove: 0.46, replace: 3.35 });
  assert.equal(lines[1].description, 'Laminated - comp. shingle rfg. - w/out felt');
  assert.equal(lines[2].description, 'Remove Additional charge for high roof (2 stories or greater)');
  assert.ok(lines[3].edited && lines[3].custom);
});

test('no tax column: price read, tax unknown', () => {
  const [l] = extractEstimate(N).lines;
  assert.equal(l.unitPrice, 41.55); assert.equal(l.tax, null); assert.equal(l.taxPerUnit, null);
});

test('price list codes with a release day', () => {
  assert.deepEqual(parsePriceList('FLJA8X_02MAY26'), { code: 'FLJA8X_02MAY26', region: 'FLJA8X', month: '2026-05', day: 2 });
  assert.equal(parsePriceList('FLJA8X_SEP26').month, '2026-09');
});

const files = [
  { id: 'b1', text: B, sourceKind: 'insurer' }, { id: 'b1-copy', text: B, sourceKind: 'insurer' },     // same estimate filed twice
  { id: 'a1', text: A, sourceKind: 'insurer' }, { id: 'c1', text: C, sourceKind: 'contractor' },
  { id: 'b2', text: B.replace('3.34          9.99      343.99          (0.00)        343.99', '3.30          9.99      339.99          (0.00)        339.99'), sourceKind: 'insurer' },
];

test('table: one copy per estimate, one price per list, conflicts reported, material from the printed tax', () => {
  const rows = canonicalize(extractAll(files));
  const est = uniqueEstimates(rows);
  assert.equal(est.length, 4);                                                     // b1 and its copy count once
  const t = buildTable(est);
  const sep = t.lists.FLJA8X_SEP26;
  assert.equal(sep.items[itemKey('R&R Drip edge', 'LF')].unitPrice, 3.81);
  assert.equal(sep.items[itemKey('R&R Drip edge', 'LF')].support, 3);
  const drip = sep.items[itemKey('Drip edge', 'LF')];
  assert.equal(drip.unitPrice, 3.34);                                              // tie broken by insurer count, then date
  assert.ok(drip.conflict && drip.conflict.length === 2);
  assert.equal(sep.items[itemKey('Taxes, insurance, permits & fees (Bid Item)', 'EA')], undefined);
  assert.equal(sep.items[itemKey('Flashing - pipe jack', 'EA')], undefined);      // edited price left out
  const felt = sep.items[itemKey('Roofing felt - 30 lb.', 'SQ')];
  assert.equal(Math.round(26.65 * felt.material * 0.075 * 100) / 100, 33.50);      // reproduces the printed tax
  assert.equal(materialPerUnit([{ quantity: 10, tax: 0, taxRate: 0.075 }]).material, 0);
});

test('lookup falls back to the nearest earlier month, then later; match check is leave-one-out', () => {
  const est = uniqueEstimates(canonicalize(extractAll(files)));
  const t = buildTable(est);
  const hit = lookup(t, 'FLJA8X_OCT26', itemKey('R&R Drip edge', 'LF'));
  assert.equal(hit.from, 'FLJA8X_SEP26'); assert.ok(hit.fallback);
  const early = lookup(t, 'FLJA8X_AUG26', itemKey('Remove Laminated - comp. shingle rfg. - w/ felt', 'SQ'));
  assert.equal(early.from, 'FLJA8X_OCT26');
  assert.equal(lookup(t, 'GABR8X_OCT26', itemKey('Drip edge', 'LF')), null);       // another region is not used
  const app = [{ key: 'rr_drip', description: 'R&R Drip edge', unit: 'LF' }, { key: 'drip', description: 'Drip edge', unit: 'LF' }];
  const m = matchCheck(est, app, { rr_drip: 3.81, drip: 3.40 });
  const sep = m.rows.find((r) => r.priceList === 'FLJA8X_SEP26');
  assert.equal(sep.estimates, 2);
  assert.equal(sep.beforeExact, 2);                                                // rr_drip on both, drip never
  assert.ok(sep.afterExact >= 2);
  // the insurer-only A estimate: its own lines are not in the table it is checked against
  const oct = m.rows.find((r) => r.priceList === 'FLJA8X_OCT26');
  assert.equal(oct.afterExactSameList, 0);
});

test('generated xactimate-prices.js: prices only, loads, and xactimate.js prices from the chosen list with a fallback note', () => {
  const est = uniqueEstimates(canonicalize(extractAll(files)));
  const t = buildTable(est);
  const app = JSON.parse(fs.readFileSync(new URL('./app-items.json', import.meta.url), 'utf8'));
  const js = appPricesJs(t, app, { generated: 'test', defaultCode: 'FLJA8X_SEP26' });
  for (const f of files) assert.ok(!js.includes(f.id + '"'), 'no source ids in the app file');
  assert.ok(!/b1-copy|insurer"|contractor"/.test(js));
  const ctx = { localStorage: { getItem: () => null, setItem() {} }, $: () => null, console };
  vm.createContext(ctx);
  vm.runInContext(js + '\n;globalThis.__L = XM_PRICE_LISTS;', ctx);
  assert.equal(ctx.__L.FLJA8X_SEP26.items.rr_drip[0], 3.81);
  // the app: default list, user list, fallback with a note on the line, typed price wins
  const src = fs.readFileSync(new URL('../../xactimate.js', import.meta.url), 'utf8');
  vm.runInContext(src.replace(/\(function wireXm\(\) \{[\s\S]*\}\)\(\);\s*$/, '') + `
    ;globalThis.__t = { xm, xmPrice, XM_DEFAULT_PRICES, XM_PRICE_LIST, setScope: (f) => { xmScope = f; }, xmPriced: () => xmPriced() };`, ctx);
  const T = ctx.__t;
  assert.equal(T.XM_PRICE_LIST, 'FLJA8X_SEP26');
  assert.equal(T.XM_DEFAULT_PRICES.rr_drip[2], 3.81);
  assert.equal(Object.keys(T.XM_DEFAULT_PRICES).length, app.length);              // every catalog key still there
  T.xm.priceList = 'FLJA8X_OCT26';
  assert.equal(T.xmPrice('drip').price, 3.34); assert.equal(T.xmPrice('drip').from, null);
  assert.equal(T.xmPrice('rr_drip').from, 'FLJA8X_SEP26');
  const seeded = T.xmPrice('steep12');                                             // not in these made-up estimates
  assert.ok(seeded.price == null || /hand-typed/.test(seeded.from));
  T.xm.prices = { drip: { price: 3.5 } };
  assert.equal(T.xmPrice('drip').price, 3.5); assert.equal(T.xmPrice('drip').from, null);
  T.xm.prices = {};
  T.setScope(() => ({ lines: [{ key: 'rr_drip', qty: 10 }, { key: 'drip', qty: 5 }], meas: {}, t: {}, draft: false, reportStatus: {}, withheld: [] }));
  ctx.permit = undefined; ctx.state = { address: '' };
  const E = T.xmPriced();
  assert.match(E.items[0].note, /Unit price from price list FLJA8X_SEP26/);
  assert.equal(E.items[1].note, '');
  assert.equal(E.items[0].price, 3.81);
});
