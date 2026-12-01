// Xactimate line-item prices from estimate text (pdftotext -layout output).
//
// Every Xactimate estimate prints its price list code (FLJA8X_SEP26 = Jacksonville, September 2026) and, for each line,
// the quantity, unit, unit price (or REMOVE / REPLACE / RESET parts) and tax. This module reads those lines back:
//   extractEstimate(text, { source, sourceKind }) -> { meta, lines }
// and, run as a script, turns folders of .txt files into observations (one JSON line per priced line item):
//   node tools/prices/extract-prices.mjs --in <dir|file>... [--kind insurer|contractor] --out observations.jsonl
//
// Layouts handled (picked from the column header above the lines, then confirmed by the line's own arithmetic):
//   B  DESCRIPTION  QUANTITY  UNIT PRICE  TAX  [O&P]  RCV  [DEPREC.  ACV]   (description and numbers on one line)
//   A  N. description            (own line)                                   (numbers on the next line)
//      qty UNIT  price  tax  [O&P]  RCV ...
//   C  DESCRIPTION  QTY  [RESET]  REMOVE  REPLACE  TAX  [O&P]  TOTAL          (unit price = reset + remove + replace)
// A line counts only when qty x unit price + tax (+ O&P) equals the printed RCV / TOTAL to the cent (±0.02 for
// rounding), so a misread column never becomes a price. Wrapped descriptions are joined when the next word could
// not have fitted on the first line (word-wrap test against the column width) or the joined text is a description
// seen whole elsewhere. "R&R", "Remove", "Detach & Reset" and plain items stay distinct (they are priced differently).
// Lines that carry the estimator's own price (bid items, paid bills, agreed prices, "*" items) are flagged custom.
// No customer details are read: only the price list code, tax rate, date and the line items.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// the reader itself lives in ../../estimate-reader.js (shared with the app's supplement path); loaded here through vm
const READER_CTX = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../../estimate-reader.js', import.meta.url), 'utf8'), READER_CTX);
const R = READER_CTX.EstimateReader;
export const PRICE_LIST_RE = R.PRICE_LIST_RE;
export const parsePriceList = (code) => { const p = R.parsePriceList(code); return p ? { ...p } : p; };
export const normDesc = R.normDesc;
// results come back as plain objects of this realm (the vm context has its own Array / Object)
export const extractEstimate = (text, opts = {}) => JSON.parse(JSON.stringify(R.extractEstimate(text, opts)));

/** stable id of an estimate's priced content (the same estimate mailed and filed in Drive counts once) */
export function fingerprint(priceList, lines) {
  const h = crypto.createHash('sha1');
  h.update(String(priceList)); for (const l of lines) h.update(`|${normDesc(l.description)}|${l.quantity}|${l.unitPrice}|${l.tax}`);
  return h.digest('hex').slice(0, 16);
}

/** many texts -> observation rows. files: [{ id, text, sourceKind? , origin }] */
export function extractAll(files) {
  const dict = new Set();
  // pass 1 learns whole descriptions (own-line layouts and complete same-line ones), pass 2 uses them for wraps
  for (const f of files) extractEstimate(f.text, { dict });
  for (const f of files) for (const l of extractEstimate(f.text, { dict }).lines) if (l.layout === 'A') dict.add(normDesc(l.description));
  const rows = [];
  for (const f of files) {
    const { meta, lines } = extractEstimate(f.text, { dict, sourceKind: f.sourceKind });
    const byList = {};
    for (const l of lines) (byList[l.priceList || ''] = byList[l.priceList || ''] || []).push(l);
    for (const [pl, ls] of Object.entries(byList)) {
      const p = parsePriceList(pl);
      const est = fingerprint(pl, ls);
      for (const l of ls) rows.push({
        priceList: p ? p.code : null, month: p ? p.month : null, description: l.description, unit: l.unit,
        unitPrice: l.unitPrice, taxPerUnit: l.taxPerUnit == null ? null : Math.round(l.taxPerUnit * 1e6) / 1e6, quantity: l.quantity, tax: l.tax,
        taxRate: l.taxRate, parts: l.parts, custom: l.custom || undefined, edited: l.edited, layout: l.layout,
        estimateDate: meta.estimateDate, carrier: meta.carrier || null, source: f.id, origin: f.origin || null, sourceKind: f.sourceKind || meta.sourceKind,
        estimate: est, line: l.n, lineNo: l.lineNo,
      });
    }
  }
  return rows;
}

export function readTextFiles(inputs) {
  const files = [];
  for (const p of inputs) {
    const st = fs.statSync(p);
    const list = st.isDirectory() ? fs.readdirSync(p).filter((f) => f.endsWith('.txt')).sort().map((f) => path.join(p, f)) : [p];
    for (const f of list) files.push({ id: path.basename(f, '.txt'), text: fs.readFileSync(f, 'utf8'), origin: path.basename(path.dirname(f)) });
  }
  return files;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const a = process.argv.slice(2); const ins = []; let out = null, kind = null;
  for (let i = 0; i < a.length; i++) { if (a[i] === '--in') ins.push(a[++i]); else if (a[i] === '--out') out = a[++i]; else if (a[i] === '--kind') kind = a[++i]; }
  if (!ins.length) { console.error('usage: extract-prices.mjs --in <dir|file>... [--kind insurer|contractor] [--out observations.jsonl]'); process.exit(2); }
  const files = readTextFiles(ins).map((f) => (kind ? { ...f, sourceKind: kind } : f));
  const rows = extractAll(files);
  const body = rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');
  if (out) { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, body); console.log(`${rows.length} priced lines from ${files.length} texts -> ${out}`); }
  else process.stdout.write(body);
}
