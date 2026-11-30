// Price table per Xactimate price list, the match check against adjusters' lines, and the app's generated price file.
//
// Input: observation rows from extract-prices.mjs (one per priced line; private, they name source files).
// - uniqueEstimates(): the same estimate filed twice (mailbox + Drive) counts once (content fingerprint).
// - buildTable(): for each price list (FLJA8X_SEP26 ...) and item (description + unit): the unit price the estimates
//   print (Xactimate prices are fixed per list, so one value is expected; a second value is reported as a conflict and
//   the value most estimates print wins), the material (taxable) part per unit (the value that reproduces the printed
//   tax to the cent on the most lines), and how many estimates support it. Hand-priced lines (bid items, "*") are left out.
// - lookup(): the app's rule: the chosen list, else the nearest earlier month of the same region, else the nearest later.
// - matchCheck(): for every insurer estimate, how many lines a table prices exactly (to the cent) for that estimate's
//   own price list. "after" is leave-one-out (the estimate's own lines are not in the table it is checked against).
// - appPricesJs(): xactimate-prices.js, prices only (no names, addresses, claim numbers or file ids).
import fs from 'node:fs';
import { normDesc, parsePriceList } from './extract-prices.mjs';

const r2 = (x) => Math.round((x + 1e-9) * 100) / 100;
export const itemKey = (description, unit) => `${normDesc(description)}|${unit}`;
const listOrder = (code) => { const p = parsePriceList(code); return p ? `${p.month}-${String(p.day || 0).padStart(2, '0')}` : ''; };

export function loadRows(...files) {
  const rows = [];
  for (const f of files) if (f && fs.existsSync(f)) for (const l of fs.readFileSync(f, 'utf8').split('\n')) if (l.trim()) rows.push(JSON.parse(l));
  return rows;
}

/** rare descriptions that are a frequent one cut short (wrapped line lost) or with a note run on become that one */
export function canonicalize(rows, { minFrequent = 3 } = {}) {
  const count = new Map(), words = new Map();
  for (const r of rows) { const k = itemKey(r.description, r.unit); count.set(k, (count.get(k) || 0) + 1); words.set(k, r.description); }
  const frequent = [...count].filter(([, n]) => n >= minFrequent).map(([k]) => k);
  const map = new Map();
  for (const [k, n] of count) {
    if (n >= minFrequent) continue;
    const [d, u] = k.split('|');
    const cand = frequent.filter((f) => { const [fd, fu] = f.split('|'); return fu === u && fd !== d && (fd.startsWith(d) && d.length >= 12 && /[-/(,]$|\b(the|of|per|to|and|w\/|mod\.)$/.test(d) || d.startsWith(fd + ' ')); });
    if (cand.length === 1) map.set(k, words.get(cand[0]));
  }
  return rows.map((r) => { const c = map.get(itemKey(r.description, r.unit)); return c ? { ...r, descriptionRaw: r.description, description: c } : r; });
}

export function uniqueEstimates(rows) {
  const est = new Map();
  for (const r of rows) {
    if (!r.priceList) continue;
    let e = est.get(r.estimate);
    if (!e) est.set(r.estimate, e = { id: r.estimate, priceList: r.priceList, month: r.month, sourceKind: r.sourceKind, estimateDate: r.estimateDate, carrier: r.carrier || null, sources: new Set(), rows: [], firstSource: r.source });
    e.sources.add(r.source);
    if (r.source === e.firstSource) e.rows.push(r);           // one copy of the lines
    if (r.sourceKind === 'insurer') e.sourceKind = 'insurer';  // a carrier's estimate re-sent by the company is still the carrier's
  }
  return [...est.values()];
}

// material (taxable) part per unit: the value that reproduces the printed tax on the most lines
export function materialPerUnit(obs) {
  const pts = obs.filter((o) => o.tax != null && o.taxRate && o.quantity > 0);
  if (!pts.length) return { material: null, checked: 0, matched: 0 };
  if (pts.every((o) => o.tax === 0)) return { material: 0, checked: pts.length, matched: pts.length };
  const cands = new Set();
  for (const o of pts) { const m = o.tax / (o.quantity * o.taxRate); for (const d of [-0.01, 0, 0.01]) cands.add(r2(m + d)); cands.add(Math.round(m * 1e4) / 1e4); }
  const med = (() => { const v = pts.map((o) => o.tax / (o.quantity * o.taxRate)).sort((a, b) => a - b); return v[v.length >> 1]; })();
  let best = null;
  for (const m of cands) {
    const matched = pts.filter((o) => Math.abs(r2(o.quantity * m * o.taxRate) - o.tax) <= 0.005).length;
    const score = [matched, -Math.abs(m - med), -(String(m).length)];
    if (!best || score[0] > best.score[0] || (score[0] === best.score[0] && (score[2] > best.score[2] || (score[2] === best.score[2] && score[1] > best.score[1])))) best = { m, score, matched };
  }
  return { material: best.m, checked: pts.length, matched: best.matched };
}

/** table: { lists: { code: { region, month, day, estimates, kinds, items: { key: item } } } } */
export function buildTable(estimates, { exclude = null } = {}) {
  const lists = {};
  for (const e of estimates) {
    if (exclude && exclude === e.id) continue;
    const p = parsePriceList(e.priceList); if (!p) continue;
    const L = lists[p.code] = lists[p.code] || { region: p.region, month: p.month, day: p.day, estimates: 0, kinds: {}, items: {} };
    L.estimates++; L.kinds[e.sourceKind] = (L.kinds[e.sourceKind] || 0) + 1;
    const seen = new Set();
    for (const r of e.rows) {
      if (r.custom || r.edited || !(r.unitPrice > 0)) continue;
      const k = itemKey(r.description, r.unit);
      const it = L.items[k] = L.items[k] || { description: r.description, unit: r.unit, byPrice: {}, obs: [], estimates: 0, kinds: {}, lastDate: null };
      const pk = r.unitPrice.toFixed(2);
      const sk = k + '@' + pk;
      if (!seen.has(sk)) { it.byPrice[pk] = it.byPrice[pk] || { estimates: 0, insurer: 0, lastDate: null, carriers: {} }; it.byPrice[pk].estimates++; if (e.sourceKind === 'insurer') it.byPrice[pk].insurer++; const who = e.sourceKind === 'insurer' ? e.carrier || 'insurer' : e.sourceKind; it.byPrice[pk].carriers[who] = (it.byPrice[pk].carriers[who] || 0) + 1; if (e.estimateDate && (!it.byPrice[pk].lastDate || e.estimateDate > it.byPrice[pk].lastDate)) it.byPrice[pk].lastDate = e.estimateDate; seen.add(sk); }
      if (!seen.has(k)) { it.estimates++; it.kinds[e.sourceKind] = (it.kinds[e.sourceKind] || 0) + 1; seen.add(k); }
      it.obs.push({ quantity: r.quantity, tax: r.tax, taxRate: r.taxRate, unitPrice: r.unitPrice });
    }
  }
  for (const L of Object.values(lists)) for (const it of Object.values(L.items)) {
    const prices = Object.entries(it.byPrice).sort((a, b) => b[1].estimates - a[1].estimates || b[1].insurer - a[1].insurer || String(b[1].lastDate).localeCompare(String(a[1].lastDate)));
    it.unitPrice = +prices[0][0];
    it.support = prices[0][1].estimates;
    it.conflict = prices.length > 1 ? prices.map(([p, v]) => ({ unitPrice: +p, estimates: v.estimates, by: v.carriers })) : null;
    const m = materialPerUnit(it.obs.filter((o) => o.unitPrice === it.unitPrice));
    it.material = m.material; it.taxChecked = m.checked; it.taxMatched = m.matched;
    delete it.obs;
  }
  return { lists };
}

/** price of an item on list `code`: that list, else nearest earlier month of the same region, else nearest later */
export function lookup(table, code, key) {
  const p = parsePriceList(code); if (!p) return null;
  const L = table.lists[code];
  if (L && L.items[key]) return { ...L.items[key], from: code, fallback: false };
  const same = Object.keys(table.lists).filter((c) => table.lists[c].region === p.region && table.lists[c].items[key]);
  const me = listOrder(code);
  const earlier = same.filter((c) => listOrder(c) < me).sort((a, b) => listOrder(b).localeCompare(listOrder(a)));
  const later = same.filter((c) => listOrder(c) > me).sort((a, b) => listOrder(a).localeCompare(listOrder(b)));
  const c = earlier[0] || later[0];
  return c ? { ...table.lists[c].items[key], from: c, fallback: true } : null;
}

/**
 * appItems: [{ key, description, unit }]. appPrices: { key: unitPrice } (the app's current single table).
 * Returns per price list: insurer estimates, lines, lines in the app's item set, and exact-to-the-cent counts:
 * before (app table) and after (this table, leave-one-out, with the app's fallback rule), all lines and app items.
 */
export function matchCheck(estimates, appItems, appPrices) {
  const full = buildTable(estimates);
  const appByKey = new Map(appItems.map((a) => [itemKey(a.description, a.unit), a.key]));
  const estKeys = new Set(appItems.filter((a) => a.inEstimate !== false).map((a) => itemKey(a.description, a.unit)));  // items the estimate itself prices
  const insurer = estimates.filter((e) => e.sourceKind === 'insurer');
  const by = {};
  for (const e of insurer) {
    const loo = buildTable(estimates, { exclude: e.id });
    const B = by[e.priceList] = by[e.priceList] || { priceList: e.priceList, month: e.month, estimates: 0, lines: 0, beforeExact: 0, afterExact: 0, afterExactSameList: 0, afterFallback: 0, appLines: 0, appBeforeExact: 0, appAfterExact: 0, taxChecked: 0, taxExact: 0 };
    B.estimates++; for (const f of ['appAfterInSample', 'afterInSample', 'estLines', 'estBeforeExact', 'estAfterExact', 'estAfterInSample']) B[f] = B[f] || 0;
    for (const r of e.rows) {
      if (r.custom || r.edited || !(r.unitPrice > 0)) continue;
      const k = itemKey(r.description, r.unit);
      B.lines++;
      const appKey = appByKey.get(k);
      const before = appKey != null && appPrices[appKey] != null && Math.abs(appPrices[appKey] - r.unitPrice) < 0.005;
      const hit = lookup(loo, e.priceList, k);
      const after = !!hit && Math.abs(hit.unitPrice - r.unitPrice) < 0.005;
      const hin = lookup(full, e.priceList, k);
      if (hin && Math.abs(hin.unitPrice - r.unitPrice) < 0.005) { B.afterInSample++; if (appKey != null) B.appAfterInSample++; }
      if (before) B.beforeExact++;
      if (after) { B.afterExact++; if (!hit.fallback) B.afterExactSameList++; else B.afterFallback++; }
      if (appKey != null) { B.appLines++; if (before) B.appBeforeExact++; if (after) B.appAfterExact++; }
      if (estKeys.has(k)) { B.estLines++; if (before) B.estBeforeExact++; if (after) B.estAfterExact++; if (hin && Math.abs(hin.unitPrice - r.unitPrice) < 0.005) B.estAfterInSample++; }
      if (after && hit.material != null && r.tax != null && r.taxRate) { B.taxChecked++; if (Math.abs(r2(r.quantity * hit.material * r.taxRate) - r.tax) <= 0.005) B.taxExact++; }
    }
  }
  const rows = Object.values(by).sort((a, b) => listOrder(a.priceList).localeCompare(listOrder(b.priceList)) || a.priceList.localeCompare(b.priceList));
  const total = rows.reduce((t, r) => { for (const k of Object.keys(r)) if (typeof r[k] === 'number') t[k] = (t[k] || 0) + r[k]; return t; }, { priceList: 'ALL' });
  return { rows, total };
}

/** the latest list of the region whose share of the app's items is at least `min` */
export function defaultList(table, appItems, region = 'FLJA8X', min = 0.6) {
  const keys = appItems.filter((a) => a.inEstimate !== false).map((a) => itemKey(a.description, a.unit));
  const lists = Object.keys(table.lists).filter((c) => table.lists[c].region === region).sort((a, b) => listOrder(b).localeCompare(listOrder(a)));
  for (const c of lists) { const n = keys.filter((k) => table.lists[c].items[k]).length; if (n / keys.length >= min && table.lists[c].kinds.insurer) return { code: c, coverage: n / keys.length }; }
  return lists.length ? { code: lists[0], coverage: null } : null;
}

const js = (v) => JSON.stringify(v);
/** xactimate-prices.js: the app's item catalog and, per price list, each item's [unit price, material per unit, estimates printing that price, estimates printing the item] */
export function appPricesJs(table, appItems, { generated, defaultCode, sources }) {
  const items = appItems.map((a) => `  ${a.key}: ${js([a.description, a.unit, a.category])},`).join('\n');
  const seeds = appItems.filter((a) => a.seed && a.seed.unitPrice != null).map((a) => `  ${a.key}: ${js([a.seed.unitPrice, a.seed.material, a.seed.priceList])},`).join('\n');
  const lists = Object.keys(table.lists).sort((a, b) => listOrder(b).localeCompare(listOrder(a)) || a.localeCompare(b)).map((code) => {
    const L = table.lists[code];
    const rows = appItems.map((a) => { const it = L.items[itemKey(a.description, a.unit)]; return it ? `    ${a.key}: ${js([it.unitPrice, it.material == null ? null : it.material, it.support, it.estimates])},` : null; }).filter(Boolean);
    if (!rows.length) return null;
    return `  ${code}: { month: ${js(L.month)}, estimates: ${L.estimates}, insurer: ${L.kinds.insurer || 0}, items: {\n${rows.join('\n')}\n  } },`;
  }).filter(Boolean).join('\n');
  return `'use strict';
/* xactimate-prices.js - GENERATED by tools/prices/refresh.mjs (${generated}). Do not edit by hand: run the refresh.
 * Xactimate unit prices per price list, read from the Xactimate estimates the company has (adjusters' estimates and its
 * own${sources ? ', ' + sources : ''}). Prices only: no names, addresses, claim numbers or file ids.
 * XM_PRICE_ITEMS  key -> [description as Xactimate prints it, unit, recap category]
 * XM_PRICE_LISTS  list -> { month, estimates, insurer, items: key -> [unit price, material (taxable) part per unit,
 *                 estimates that print this price, estimates that print the item] }
 * XM_PRICE_SEED   key -> [unit price, material, list]: the hand-typed values the app used before, for items no
 *                 estimate has priced yet (last resort; the estimate line says where its price came from).
 */
const XM_PRICE_ITEMS = {
${items}
};
const XM_PRICE_LISTS = {
${lists}
};
const XM_PRICE_SEED = {
${seeds}
};
const XM_PRICE_LIST_DEFAULT = ${js(defaultCode)};
if (typeof document !== 'undefined') {         // offer the known lists in the estimate panel's price list box
  const dl = document.getElementById('xmPriceLists');
  if (dl) dl.innerHTML = Object.keys(XM_PRICE_LISTS).map((c) => '<option value="' + c + '">').join('');
}
`;
}
