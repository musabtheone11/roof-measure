// cashquote.js: the numbers on the cash Roof Replacement Proposal come from the measured roof and the prices the owner
// typed, nothing else. Roof figures below are a made-up hip roof (no customer data).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { cqQuote } = createRequire(import.meta.url)('../cashquote.js');
const L = (v) => ({ true: v });
const hip = { sloped: 2611.37, predominant: 6, byType: { eave: L(241.36), ridge: L(47.25), hip: L(152.8), rake: L(0), valley: L(0) } };
const base = { waste: 10, product: 'oc-duration', existing: 'lam', pipes: 5, chimney: true, boxVents: 1, ridgeVent: true, deckSheet: 85 };

// squares from the measured area, installed squares from the rounded squares and the waste factor (26.11 x 1.10 = 28.721 -> 28.72)
let q = cqQuote(hip, { ...base, allIn: 17345 });
assert.deepEqual(q.errors, []);
assert.equal(q.area, 2611.37); assert.equal(q.squares, 26.11); assert.equal(q.installed, 28.72); assert.equal(q.waste, 10);
assert.deepEqual(q.lengths, { eave: 241.36, rake: 0, ridge: 47.25, hip: 152.8, valley: 0, cap: 200.05 });
assert.equal(q.style, 'Hip');
// the price the owner typed, split nothing at signing / half on delivery / half on completion, to the cent
assert.equal(q.price.total, 17345);
assert.deepEqual(q.price.schedule.map((s) => s.amount), [0, 8672.5, 8672.5]);
// a price that does not halve evenly still adds up to the cent
q = cqQuote(hip, { ...base, allIn: 17345.01 });
assert.deepEqual(q.price.schedule.map((s) => s.amount), [0, 8672.5, 8672.51]);
// price per installed square (35.06 SQ x $525 = $18,406.50 on another made-up roof) plus typed extras
const r2 = { ...hip, sloped: 3187.0 };
q = cqQuote(r2, { ...base, perSquare: 525 });
assert.equal(q.installed, 35.06); assert.equal(q.price.total, 18406.5);
q = cqQuote(r2, { ...base, perSquare: 525, extras: 425.25 });
assert.equal(q.price.total, 18831.75);
// no typed price: no proposal (a price is never made up)
q = cqQuote(hip, { ...base });
assert.equal(q.price, null); assert.match(q.errors.join(' '), /price/i);
q = cqQuote(hip, { ...base, perSquare: -5 }); assert.equal(q.price, null);
// no measured roof: no proposal
q = cqQuote({ sloped: 0, byType: {} }, { ...base, allIn: 1000 }); assert.match(q.errors.join(' '), /measure/i);
// materials follow the measured lengths and the typed counts
q = cqQuote(hip, { ...base, allIn: 17345 });
const mat = Object.fromEntries(q.materials.map((m) => [m.material, m.qty]));
assert.deepEqual(mat, { 'Field shingles': '28.72 SQ', 'Hip and ridge cap': '200.05 LF', 'Starter course': '241.36 LF', Underlayment: '26.11 SQ', 'Drip edge': '241.36 LF', 'Ridge vent': '47.25 LF', 'Pipe flashings': '5 EA', 'Chimney flashing': '1 EA', 'Box vent': '1 EA' });
assert.ok(q.include.some((s) => /Shingle-over ridge vent, 48 LF/.test(s)));
assert.ok(q.include.some((s) => /^5 new lead pipe flashings$/.test(s)));
// a gable roof: drip edge and style follow the rakes; nothing on the roof that was not counted
const gable = { sloped: 1800, byType: { eave: L(120), ridge: L(40), hip: L(0), rake: L(90), valley: L(12) } };
q = cqQuote(gable, { waste: 12, product: 'oc-duration', existing: 'tab3', pipes: 0, chimney: false, boxVents: 0, ridgeVent: false, allIn: 12000 });
assert.equal(q.style, 'Gable'); assert.equal(q.lengths.cap, 40); assert.equal(q.installed, 20.16);
const mg = Object.fromEntries(q.materials.map((m) => [m.material, m.qty]));
assert.equal(mg['Drip edge'], '210.00 LF'); assert.equal(mg['Valley metal'], '12.00 LF');
assert.ok(!('Pipe flashings' in mg) && !('Chimney flashing' in mg) && !('Box vent' in mg) && !('Ridge vent' in mg));
assert.equal(q.existingText, '3 tab shingle');
// the manufacturer follows the product chosen
q = cqQuote(hip, { ...base, product: 'gaf-hdz', allIn: 17345 });
assert.match(q.productName, /GAF Timberline HDZ/); assert.equal(q.maker, 'GAF');
console.log('cash quote: squares and installed squares, lengths, roof style, typed price only, 0/50/50 to the cent, materials from the roof and counts');
