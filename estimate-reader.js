'use strict';
/* estimate-reader.js - reads Xactimate estimate text (pdftotext -layout style lines) back into line items.
 * One copy for both users: the price agent (tools/prices/extract-prices.mjs loads this file through node:vm) and the
 * app's supplement path (loaded as a page script; the carrier PDF's text is rebuilt into layout lines by pdf-text.mjs).
 * No customer details are kept by extractEstimate; readCarrierEstimate also reads the claim fields of the one estimate
 * the owner uploaded, in the browser only.
 *
 * Layouts handled (picked from the column header above the lines, then confirmed by the line's own arithmetic):
 *   B  DESCRIPTION  QUANTITY  UNIT PRICE  TAX  [O&P]  RCV  [DEPREC.  ACV]   (description and numbers on one line)
 *   A  N. description            (own line)                                   (numbers on the next line)
 *      qty UNIT  price  tax  [O&P]  RCV ...
 *   C  DESCRIPTION  QTY  [RESET]  REMOVE  REPLACE  TAX  [O&P]  TOTAL          (unit price = reset + remove + replace)
 * A line counts only when qty x unit price + tax (+ O&P) equals the printed RCV / TOTAL to the cent (+-0.02). */
(function (root) {
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const PRICE_LIST_RE = /\b([A-Z]{4}[0-9A-Z]{2})_(\d{2})?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(\d{2})\b/g;
const UNITS = 'SQ|SF|LF|EA|HR|SY|CF|CY|DA|WK|MO|SH|RL|BX|GL|TN|LS|PR|ST|BD|RM|CT|DY|MN|LB|GA|KT|PK|BG|TB|SE|PC';
const NUM = /^\(?<?-?\$?\d[\d,]*\.\d{2}>?\)?$/;
const OWN_COMPANY = /DIVERSITY (ROOFING|CONTRACTING)/i;
// carrier named at the top of the estimate (reported with price conflicts: some carriers print their own prices)
const CARRIERS = ['USAA', 'Universal', 'Citizens', 'State Farm', 'Allstate', 'Tower Hill', 'Security First', 'Heritage', 'American Integrity',
  'Southern Oak', 'Florida Peninsula', 'Edison', 'Slide', 'Homeowners Choice', 'Olympus', 'Frontline', "People's Trust", 'Farmers', 'Liberty Mutual',
  'Progressive', 'Travelers', 'Nationwide', 'Safeco', 'American Strategic', 'Florida Family', 'First Protective', 'Cypress', 'Monarch', 'TypTap',
  'Vault', 'Openly', 'Chubb', 'Foremost', 'Kin Insurance', 'Velocity', 'Florida Specialty', 'Weston', 'Centauri', 'Safepoint', 'Capitol Preferred',
  'Avatar', 'Bankers', 'Amica', 'Erie', 'Hippo', 'Lemonade', 'Mercury', 'Philadelphia', 'QBE', 'SageSure', 'Stillwater', 'Universal Insurance'];
const CARRIER_RE = new RegExp(`\\b(${CARRIERS.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');
const CUSTOM = /\bbid item\b|paid bill|agreed price|lump sum|\*\s*$|\(bid\)|\ballowance\b/i;

const r2 = (x) => Math.round((x + 1e-9) * 100) / 100;
const num = (t) => { const neg = /^\(|^<|^-/.test(t); const v = parseFloat(t.replace(/[^\d.]/g, '')); return neg ? -v : v; };

/** "FLJA8X_02MAY26" -> { code, region: 'FLJA8X', month: '2026-05', day: 2 } */
function parsePriceList(code) {
  const m = new RegExp(PRICE_LIST_RE.source).exec(code || '');
  if (!m) return null;
  return { code: m[0], region: m[1], month: `20${m[4]}-${String(MONTHS.indexOf(m[3]) + 1).padStart(2, '0')}`, day: m[2] ? +m[2] : null };
}

/** description key: case, spacing and quote marks do not make a different item */
function normDesc(s) {
  return String(s || '').replace(/[‘’′`]/g, "'").replace(/[“”″]/g, '"').replace(/\s+/g, ' ').replace(/\s+([,.])/g, '$1').trim().toLowerCase();
}
const cleanDesc = (s) => String(s || '').replace(/^(R&R|Remove|Detach & Reset);/, '$1').replace(/^[l|I]\.\s+/, '').replace(/[‘’′`]/g, "'").replace(/[“”″]/g, '"').replace(/\s+/g, ' ').trim();

function headerKind(line) {
  if (!/\bDESCRIPTION\b/.test(line) && !/\bQUANTITY\b.*\bUNIT\b/.test(line)) return null;
  if (!/\b(QUANTITY|QTY)\b/.test(line)) return null;
  if (!/\bTAX\b/.test(line)) return /\bUNIT\b/.test(line) && /\bRCV\b|\bTOTAL\b/.test(line) ? { layout: 'B', op: /O&P/.test(line), tax: false } : null;
  if (/\bREMOVE\b/.test(line) && /\bREPLACE\b/.test(line)) return { layout: 'C', reset: /\bRESET\b/.test(line), op: /O&P/.test(line), tax: true };
  if (/\bUNIT\b/.test(line) || /UNIT PRICE|UNITPRICE/.test(line)) return { layout: 'B', op: /O&P/.test(line), tax: true };
  return null;
}

// numbers after "qty UNIT" on a line; null when the line has no such tail
const TAIL = new RegExp(`(^|\\s)(\\d[\\d,]*\\.\\d{2})\\s*(${UNITS})\\b`, 'g');
function numericTail(line) {
  for (const m of line.matchAll(TAIL)) {
    const after = line.slice(m.index + m[0].length).trim().split(/\s+/);
    const nums = []; let edited = false;
    for (const t of after) {
      if (NUM.test(t)) nums.push(num(t));
      else if (t === '*' && nums.length >= 1) edited = true;           // Xactimate marks a unit price changed by hand with *
      else if (/^\.\d{2}$/.test(t)) nums.push(+t);
      else break;
    }
    if (nums.length >= 2) return { qtyCol: m.index + m[1].length, qty: num(m[2]), unit: m[3], nums, edited, before: line.slice(0, m.index + m[1].length) };
  }
  return null;
}

// try the column readings the header allows; return the one whose arithmetic closes
function readNumbers(qty, nums, hdr) {
  const close = (price, tax, op, total) => Math.abs(r2(qty * price) + tax + op - total) <= 0.021 + Math.abs(qty) * 0.00005;
  const tries = [];
  if (hdr.layout === 'C') {
    hdr = { tax: true, ...hdr };
    const opFirst = hdr.op ? [1, 0] : [0, 1];
    for (const op of opFirst) for (let k = 1; k <= (hdr.reset ? 3 : 2); k++) {
      if (nums.length < k + 2 + op) continue;
      const parts = nums.slice(0, k), tax = nums[k], o = op ? nums[k + 1] : 0, total = nums[k + 1 + op];
      // the parts may also be priced separately: total = qty*remove + qty*replace (each rounded) + tax
      const price = r2(parts.reduce((s, v) => s + v, 0));
      const sepTotal = r2(parts.reduce((s, v) => s + r2(qty * v), 0)) + tax + o;
      if (close(price, tax, o, total) || Math.abs(sepTotal - total) <= 0.021) tries.push({ price, tax, op: o, total, parts, k });
    }
    // REMOVE / REPLACE / RESET names for the parts (blank RESET cells drop out of the text)
    for (const t of tries) {
      const names = hdr.reset ? (t.k === 3 ? ['reset', 'remove', 'replace'] : ['remove', 'replace']) : ['remove', 'replace'];
      t.split = Object.fromEntries(t.parts.map((v, i) => [names[i + names.length - t.k] || `p${i}`, v]));
    }
  } else {
    const opFirst = hdr.op === false ? [0, 1] : [1, 0];
    for (const op of opFirst) {
      if (nums.length < 3 + op) continue;
      const price = nums[0], tax = nums[1], o = op ? nums[2] : 0, total = nums[2 + op];
      if (close(price, tax, o, total)) tries.push({ price, tax, op: o, total, after: nums.slice(3 + op) });   // after: DEPREC., ACV
    }
    // no TAX column (some carriers print tax only in the summary): qty x price = RCV
    if (!tries.length && nums.length >= 2 && close(nums[0], 0, 0, nums[1]) && hdr.tax !== true) tries.push({ price: nums[0], tax: null, op: 0, total: nums[1] });
  }
  return tries[0] || null;
}

const START = /^(\s*)(?:[A-Z]{1,3}\d{0,3}\s+)?(\d{1,3})\.\s+(\S.*)$/;
const STOP_LINE = /^\s*(Totals?:|Total |CONTINUED|DESCRIPTION|Line Item Totals|Area:|Page:|Coverage:|Subtotal)/i;

function metaOf(lines, text, from, to) {
  const block = lines.slice(from, to).join('\n');
  const codes = [...block.matchAll(PRICE_LIST_RE)].map((m) => m[0]);
  const date = /Date Est\. Completed:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(block) || /Date Entered:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(block) || /\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/.exec(block);
  return { codes, date: date ? `${date[3]}-${date[1].padStart(2, '0')}-${date[2].padStart(2, '0')}` : null };
}

// "Material Sales Tax (7.5%)", "Material Sales Tax @ 7.500%", or the rate on the next line under the label
function taxRates(lines) {
  const out = [];
  lines.forEach((l, i) => {
    const at = l.indexOf('Material Sales Tax'); if (at < 0) return;
    const seg = l.slice(at + 18).split(/\b[A-Z][a-z]+\.? ?(?:Home |Rental |Food )?Tax\b/)[0];
    let m = /\(?@?\s*(\d{1,2}(?:\.\d+)?)\s*%/.exec(seg);
    if (!m && lines[i + 1]) {
      for (const mm of lines[i + 1].matchAll(/\((\d{1,2}(?:\.\d+)?)%\)/g)) if (Math.abs(mm.index - at - 9) <= 14) { m = mm; break; }
    }
    if (m) out.push({ line: i, rate: +m[1] / 100 });
  });
  return out;
}

/**
 * One estimate text -> { meta, lines }. Each line: { n, description, unit, quantity, unitPrice, tax, taxPerUnit,
 * op, total, layout, parts, custom, lineNo, priceList, taxRate }. `dict` (normalised descriptions seen whole) helps
 * join wrapped descriptions; pass the same Set across files and run twice for the best joins.
 */
function extractEstimate(text, opts = {}) {
  const lines = String(text).replace(/\f/g, '\n').split('\n');
  const dict = opts.dict || new Set();
  const rates = taxRates(lines);
  const own = OWN_COMPANY.test(lines.slice(0, 12).join('\n')) || /Estimator:\s+Diversity/i.test(text) || (text.match(/^\s*DIVERSITY (?:ROOFING|CONTRACTING)(?: LLC)?\s*$/gim) || []).length >= 2;
  // price list sections: each "Price List:" header starts one; lines before the first take the first code in the file
  const plMarks = [];
  lines.forEach((l, i) => { if (/Price List/i.test(l)) { const c = [...(l + ' ' + (lines[i + 1] || '')).matchAll(PRICE_LIST_RE)].map((m) => m[0]); if (c.length) plMarks.push({ line: i, code: c[c.length - 1] }); } });
  const anyCode = (text.match(PRICE_LIST_RE) || [])[0] || null;
  const codeAt = (i) => { let c = null; for (const p of plMarks) if (p.line <= i) c = p.code; return c || (plMarks[0] && plMarks[0].code) || anyCode; };
  const rateAt = (i) => { const after = rates.find((r) => r.line >= i); return (after || rates[rates.length - 1] || {}).rate ?? null; };

  let hdr = { layout: 'B', op: null };
  const raw = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const h = headerKind(line); if (h) { hdr = h; continue; }
    const tail = numericTail(line); if (!tail) continue;
    const got = readNumbers(tail.qty, tail.nums, hdr); if (!got) continue;
    let first = tail.before.replace(/\s+$/, '');
    let n = null, indent = null, descStart = null, layout = hdr.layout;
    const s = START.exec(first);
    if (s && s[3].trim()) { n = +s[2]; indent = s[1].length; descStart = first.length - s[3].length; first = s[3]; }
    else if (!first.trim()) {
      // layout A: the description is on the line(s) above, from the numbered line down
      layout = hdr.layout === 'C' ? 'C' : 'A';
      let j = i - 1; const parts = [];
      while (j >= 0 && i - j <= 4) {
        const l = lines[j];
        if (!l.trim()) { if (parts.length) break; j--; continue; }
        if (numericTail(l) || headerKind(l) || STOP_LINE.test(l)) break;
        parts.unshift(l.trim());
        const st = START.exec(l); if (st) { n = +st[2]; parts[0] = st[3].trim(); break; }
        j--;
      }
      if (n == null) continue;           // unnumbered description above: not a line item we can trust
      first = parts.join(' ');
      dict.add(normDesc(first));
    } else {
      first = first.trim();               // unnumbered line with description and numbers
      descStart = tail.before.length - tail.before.trimStart().length; indent = descStart;
    }
    // continuation lines (wrapped description) for same-line layouts
    const cont = [];
    if (layout !== 'A') {
      for (let j = i + 1; j < lines.length && cont.length < 3; j++) {
        const l = lines[j];
        if (!l.trim() || numericTail(l) || headerKind(l) || STOP_LINE.test(l) || START.test(l)) break;
        const ind = l.length - l.trimStart().length;
        if (descStart != null && (ind < (indent ?? 0) - 1 || ind > descStart + 2)) break;
        if (/\d[\d,]*\.\d{2}\s*$/.test(l.trim()) && l.trim().split(/\s+/).length > 6) break;
        cont.push(l.trim());
      }
    }
    raw.push({ i, n, first, cont, descStart, layout, tail, got, hdr });
  }
  // description column width: the longest first-line description of same-line items in this text
  const width = {};
  for (const r of raw) if (r.layout !== 'A') width[r.layout] = Math.max(width[r.layout] || 0, r.first.length);
  const out = [];
  for (const r of raw) {
    let desc = r.first;
    if (r.layout !== 'A' && r.cont.length) {
      const W = width[r.layout] || 0;
      let cur = desc;
      for (const c of r.cont) {
        const word = c.split(/\s+/)[0];
        const wraps = (cur.length + 1 + word.length > W - 1) || / -$|\bw\/$|\b(the|of|per|to|and|or|for|up|with|w\/out)$/i.test(cur);
        const joined = cur + (/[-/]$/.test(cur) && !/\s-$/.test(cur) ? '' : ' ') + c;
        const known = dict.has(normDesc(joined)) || [...dict].some((d) => d.startsWith(normDesc(joined) + ' '));
        const curKnownWhole = dict.has(normDesc(cur)) && !known;
        if ((known || (wraps && c.length <= W + 2 && !/[.:]$/.test(c) && !curKnownWhole))) { cur = joined; if (dict.has(normDesc(cur))) break; } else break;
        if (cur.length - desc.length > 2 * W) break;
      }
      desc = cur;
    }
    desc = cleanDesc(desc);
    const priceList = codeAt(r.i);
    const rate = rateAt(r.i);
    out.push({
      n: r.n, lineNo: r.i + 1, description: desc, unit: r.tail.unit, quantity: r.tail.qty, unitPrice: r.got.price,
      tax: r.got.tax, taxPerUnit: r.got.tax == null ? null : r.tail.qty ? r.got.tax / r.tail.qty : 0, op: r.got.op, total: r.got.total,
      deprec: r.got.after && r.got.after.length >= 2 ? Math.abs(r.got.after[0]) : null, acv: r.got.after && r.got.after.length >= 2 ? r.got.after[1] : null,
      parts: r.got.split || null, layout: r.layout, custom: CUSTOM.test(desc) || r.tail.edited, edited: r.tail.edited || undefined, priceList, taxRate: rate,
    });
  }
  const m = metaOf(lines, text, 0, lines.length);
  const sourceKind = opts.sourceKind || (own ? 'contractor' : 'insurer');
  const cm = sourceKind === 'insurer' ? CARRIER_RE.exec(lines.slice(0, 80).join('\n')) : null;
  const carrier = cm ? CARRIERS.find((c) => c.toLowerCase() === cm[1].toLowerCase()) : null;
  return { meta: { codes: [...new Set(m.codes)], estimateDate: m.date, sourceKind, carrier, taxRates: [...new Set(rates.map((x) => x.rate))] }, lines: out };
}


  // ------------------------------------------------------------------ one carrier estimate for the supplement path
  const money = (s) => (s == null ? null : Math.abs(num(String(s).trim())));
  const isoDate = (s) => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s || ''); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };
  const field = (lines, label) => { const re = new RegExp(label + '\\s*:?\\s+(\\S.*?)(\\s{2,}|$)', 'i'); for (const l of lines) { const m = re.exec(l); if (m) return m[1].trim(); } return null; };
  /**
   * The carrier's estimate the owner uploaded -> { meta, areas }. A line's area is the name on the next
   * "Totals: <name>" line after it (Xactimate closes every room / roof area that way).
   * meta: { priceList, carrier, claim, policy, dateOfLoss, estimateDate, deductible, rcv, hasOP }
   * areas: [{ name, lines: [{ n, description, quantity, unit, unitPrice, tax, op, rcv, deprec, acv, custom }] }]
   */
  // the carrier: a heading line above "Insured:" that names an insurer; a known carrier name in that header block next;
  // never a word from a line item (a "universal starter course" is not Universal Insurance)
  function carrierName(lines) {
    const end = lines.findIndex((l) => /^\s*Insured\s*:/i.test(l)); const head = lines.slice(0, end > 0 ? end : 15);
    const named = head.map((l) => l.trim()).find((l) => /insurance|mutual|casualty|exchange|indemnity|assurance|underwriters|\bcompany\b|\bins\.? co/i.test(l) && l.length < 80);
    if (named) return named.replace(/\s{2,}.*$/, '');
    const m = CARRIER_RE.exec(head.join('\n')); return m ? CARRIERS.find((c) => c.toLowerCase() === m[1].toLowerCase()) : null;
  }
  function readCarrierEstimate(text) {
    const lines = String(text).replace(/\f/g, '\n').split('\n');
    const ex = extractEstimate(text, { sourceKind: 'insurer' });
    const totals = []; lines.forEach((l, i) => { const m = /^\s*Totals?:\s*(\S.*?)\s{2,}/.exec(l) || /^\s*Totals?:\s*(\S.*)$/.exec(l); if (m && !/^Line Item/i.test(l.trim())) totals.push({ i, name: m[1].trim() }); });
    const areas = [];
    for (const l of ex.lines) {
      const t = totals.find((x) => x.i >= l.lineNo - 1); const name = t ? t.name : 'Roof';
      let a = areas.find((x) => x.name === name); if (!a) { a = { name, lines: [], first: l.lineNo - 1, stat: null }; areas.push(a); }
      a.lines.push({ n: l.n, description: l.description, quantity: l.quantity, unit: l.unit, unitPrice: l.unitPrice, tax: l.tax, op: l.op || 0, rcv: l.total, deprec: l.deprec || 0, acv: l.acv == null ? l.total : l.acv, custom: !!l.custom });
    }
    // the carrier's measurement line printed under an area heading ("1345.22 Surface Area ...", "Height: 8' 404.33 SF
    // Walls ..."): the closest one above the area's first line item, never across the previous area's Totals line
    const STAT = /Surface Area|SF Walls|SF Ceiling|Total Perimeter|Number of Squares|^\s*Height:/;
    for (const a of areas) {
      for (let i = a.first - 1; i >= 0 && i >= a.first - 15; i--) { if (/^\s*Totals?:/.test(lines[i])) break; if (STAT.test(lines[i])) { a.stat = lines[i].trim().replace(/\s{2,}/g, '   '); break; } }
      delete a.first;
    }
    const sumLine = (label) => { for (const l of lines) { const m = new RegExp('^\\s*' + label + '\\s+\\(?\\$?([\\d,]+\\.\\d{2})\\)?\\s*$').exec(l); if (m) return money(m[1]); } return null; };
    const hdr = lines.find((l) => /\bDESCRIPTION\b/.test(l) && /\b(QUANTITY|QTY)\b/.test(l)) || '';
    const meta = {
      priceList: ex.meta.codes[0] || null, carrier: carrierName(lines), insured: field(lines, 'Insured'),
      claim: field(lines, 'Claim Number'), policy: field(lines, 'Policy Number'),
      dateOfLoss: isoDate(field(lines, 'Date of Loss')), estimateDate: ex.meta.estimateDate,
      deductible: sumLine('Less Deductible'), rcv: sumLine('Replacement Cost Value'), hasOP: /O&P/.test(hdr),
    };
    // the reconciliation check: the lines read must add up to the carrier's own printed total (the Line Item Totals row,
    // which covers every coverage; else the sum of the summaries' Replacement Cost Values), to the cent. A line the
    // reader could not close, a page cut off, or a second coverage all show up here instead of in the requested amount.
    const linesRcv = Math.round(areas.reduce((s, a) => s + a.lines.reduce((t, l) => t + (l.rcv || 0), 0), 0) * 100) / 100;
    let printed = null;
    const lit = lines.find((l) => /^\s*Line Item Totals?\b/i.test(l));
    if (lit) { const nums = (lit.match(/\(?\$?[\d,]+\.\d{2}\)?/g) || []).map((t) => money(t)); if (nums.length >= 3) printed = meta.hasOP ? nums[2] : nums[1]; }
    if (printed == null) { const all = []; for (const l of lines) { const m2 = /^\s*Replacement Cost Value\s+\(?\$?([\d,]+\.\d{2})\)?\s*$/.exec(l); if (m2) all.push(money(m2[1])); } if (all.length) printed = Math.round(all.reduce((s, v) => s + v, 0) * 100) / 100; }
    meta.rcvCheck = { ok: printed != null && Math.abs(printed - linesRcv) <= 0.011, linesRcv, printed };
    return { meta, areas };
  }

  root.EstimateReader = { PRICE_LIST_RE, parsePriceList, normDesc, extractEstimate, readCarrierEstimate };
})(typeof globalThis !== 'undefined' ? globalThis : this);
