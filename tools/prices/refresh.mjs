// One command: estimate PDFs on disk -> observations -> price table -> match check -> xactimate-prices.js.
//   node tools/prices/refresh.mjs                 (defaults below; nothing leaves the machine, no model or web calls)
//   node tools/prices/refresh.mjs --check         (everything except writing xactimate-prices.js)
// Inputs (all private, git-ignored):
//   bench/private/email/raw/*.pdf        mailbox copies (bench/private/email/parsed.jsonl says which are the company's own)
//   bench/private/prices/drive/raw/*.pdf Drive copies pulled read-only by the price agent
//   bench/private/prices/scans/*.txt     image-only insurer estimates typed from their page images (price list + lines)
//   bench/private/prices/web.jsonl       prices from public web pages, one row per line item, each with its url,
//                                        retrieval date and the price list it names (rows without a list are ignored)
// Outputs: bench/private/prices/{observations.jsonl, table.json, match.json, summary.md} and ./xactimate-prices.js.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractAll, parsePriceList } from './extract-prices.mjs';
import { canonicalize, uniqueEstimates, buildTable, matchCheck, defaultList, appPricesJs, itemKey, loadRows } from './price-table.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
const P = (p) => path.resolve(ROOT, p);
const PRIV = P(arg('--out', 'bench/private/prices'));
const SOURCES = [
  { origin: 'email', pdfs: P('bench/private/email/raw'), index: P('bench/private/email/parsed.jsonl') },
  { origin: 'drive', pdfs: P('bench/private/prices/drive/raw') },
  // image-only estimates read from their page images and typed in the estimate's own layout (insurer estimates);
  // each line still has to pass the qty x price + tax = RCV check, which catches a misread digit
  { origin: 'scan', texts: P('bench/private/prices/scans'), sourceKind: 'insurer' },
];
const WEB = P(arg('--web', 'bench/private/prices/web.jsonl'));
const ITEMS = P(arg('--items', 'tools/prices/app-items.json'));
const APP = P(arg('--app', 'xactimate-prices.js'));
const CHECK_ONLY = process.argv.includes('--check');

// 1. text of every PDF (pdftotext -layout, cached next to the observations)
function texts() {
  const files = [];
  for (const s of SOURCES) {
    if (s.texts) {
      if (fs.existsSync(s.texts)) for (const f of fs.readdirSync(s.texts).filter((x) => x.endsWith('.txt')).sort()) files.push({ id: f.replace(/\.txt$/, ''), origin: s.origin, text: fs.readFileSync(path.join(s.texts, f), 'utf8'), sourceKind: s.sourceKind });
      continue;
    }
    if (!fs.existsSync(s.pdfs)) continue;
    const kind = new Map();
    if (s.index && fs.existsSync(s.index)) for (const l of fs.readFileSync(s.index, 'utf8').split('\n')) if (l.trim()) { const r = JSON.parse(l); if (r.kind === 'xact') kind.set(r.file, r.contractor ? 'contractor' : 'insurer'); }
    const dir = path.join(PRIV, 'txt', s.origin); fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(s.pdfs).filter((x) => /\.pdf$/i.test(x)).sort()) {
      const id = f.replace(/\.pdf$/i, ''), txt = path.join(dir, id + '.txt'), pdf = path.join(s.pdfs, f);
      if (!fs.existsSync(txt) || fs.statSync(txt).mtimeMs < fs.statSync(pdf).mtimeMs) {
        try { execFileSync('pdftotext', ['-layout', pdf, txt], { stdio: 'ignore' }); } catch { fs.writeFileSync(txt, ''); }
      }
      const text = fs.readFileSync(txt, 'utf8');
      if (!/Price List|RCV|REPLACE/.test(text)) continue;
      files.push({ id, origin: s.origin, text, sourceKind: kind.get(id) });
    }
  }
  return files;
}

// web rows: { priceList, description, unit, unitPrice, taxPerUnit?, url, retrieved } -> observation rows, one estimate per url
function webRows() {
  if (!fs.existsSync(WEB)) return [];
  return loadRows(WEB).filter((w) => parsePriceList(w.priceList) && w.url && w.unitPrice > 0).map((w) => ({
    priceList: parsePriceList(w.priceList).code, month: parsePriceList(w.priceList).month, description: w.description, unit: w.unit,
    unitPrice: w.unitPrice, taxPerUnit: w.taxPerUnit ?? null, quantity: w.quantity ?? null, tax: w.tax ?? null, taxRate: w.taxRate ?? null,
    estimateDate: w.retrieved || null, source: w.url, origin: 'web', sourceKind: 'web', estimate: 'web:' + w.url + ':' + w.priceList,
  }));
}

const money = (x) => (x == null ? '' : x.toFixed(2));
const pct = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : '-');

export function refresh() {
  const files = texts();
  const rows = canonicalize(extractAll(files).concat(webRows()));
  fs.mkdirSync(PRIV, { recursive: true });
  fs.writeFileSync(path.join(PRIV, 'observations.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const est = uniqueEstimates(rows);
  const table = buildTable(est);
  const appItems = JSON.parse(fs.readFileSync(ITEMS, 'utf8'));
  const appPrices = Object.fromEntries(appItems.filter((a) => a.seed).map((a) => [a.key, a.seed.unitPrice]));
  const match = matchCheck(est, appItems, appPrices);
  const def = defaultList(table, appItems);
  fs.writeFileSync(path.join(PRIV, 'table.json'), JSON.stringify(table, null, 1));
  fs.writeFileSync(path.join(PRIV, 'match.json'), JSON.stringify(match, null, 1));

  // summary (private: it is about the estimates on file, not about any one customer, but it stays with the data)
  const S = [];
  const lists = Object.entries(table.lists).sort((a, b) => (b[1].month + (b[1].day || 0)).localeCompare(a[1].month + (a[1].day || 0)) || a[0].localeCompare(b[0]));
  S.push(`# Xactimate price table (${new Date().toISOString().slice(0, 10)})`, '');
  S.push(`${files.length} estimate texts, ${rows.length} priced lines, ${est.length} distinct estimates (${est.filter((e) => e.sourceKind === 'insurer').length} insurer, ${est.filter((e) => e.sourceKind === 'contractor').length} company, ${est.filter((e) => e.sourceKind === 'web').length} web).`, '');
  S.push(`Default list for the app: ${def ? def.code + (def.coverage != null ? ` (${pct(def.coverage, 1)} of the estimate's items)` : '') : 'none'}.`, '');
  S.push('| price list | month | estimates (insurer/company/web) | items | app items | conflicts |', '|---|---|---|---|---|---|');
  const appKeys = new Set(appItems.map((a) => itemKey(a.description, a.unit)));
  for (const [c, L] of lists) {
    const its = Object.entries(L.items);
    S.push(`| ${c} | ${L.month} | ${L.estimates} (${L.kinds.insurer || 0}/${L.kinds.contractor || 0}/${L.kinds.web || 0}) | ${its.length} | ${its.filter(([k]) => appKeys.has(k)).length} | ${its.filter(([, i]) => i.conflict).length} |`);
  }
  S.push('', '## Match check: insurer lines priced exactly (to the cent) for the estimate\'s own price list', '',
    'before = the app\'s old hand-typed table; after = this table built without the estimate being checked (leave-one-out), with the app\'s fallback to the nearest month.', '',
    'in-sample = the table as shipped (the estimate itself included), the fair comparison with the old table, which was typed from these same files.', '',
    '| price list | estimates | lines | before | after | after, same list | in-sample | app-item lines | before | after | in-sample | tax exact (after) |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of [...match.rows, match.total]) S.push(`| ${r.priceList} | ${r.estimates} | ${r.lines} | ${r.beforeExact} (${pct(r.beforeExact, r.lines)}) | ${r.afterExact} (${pct(r.afterExact, r.lines)}) | ${r.afterExactSameList} | ${r.afterInSample} (${pct(r.afterInSample, r.lines)}) | ${r.appLines} | ${r.appBeforeExact} (${pct(r.appBeforeExact, r.appLines)}) | ${r.appAfterExact} (${pct(r.appAfterExact, r.appLines)}) | ${r.appAfterInSample} (${pct(r.appAfterInSample, r.appLines)}) | ${r.taxExact}/${r.taxChecked} |`);
  S.push('', 'Lines of the items the app\'s estimate itself prices (the original 48 keys):', '', '| price list | lines | before | after (leave-one-out) | in-sample |', '|---|---|---|---|---|');
  for (const r of [...match.rows, match.total]) if (r.estLines) S.push(`| ${r.priceList} | ${r.estLines} | ${r.estBeforeExact} (${pct(r.estBeforeExact, r.estLines)}) | ${r.estAfterExact} (${pct(r.estAfterExact, r.estLines)}) | ${r.estAfterInSample} (${pct(r.estAfterInSample, r.estLines)}) |`);
  S.push('', '## Conflicts (same list, same item, more than one printed price)', '');
  for (const [c, L] of lists) for (const it of Object.values(L.items)) if (it.conflict) S.push(`- ${c} ${it.description} (${it.unit}): ${it.conflict.map((x) => `${money(x.unitPrice)} x${x.estimates} (${Object.entries(x.by).map(([w, n]) => w + (n > 1 ? ' ' + n : '')).join(', ')})`).join('; ')}`);
  S.push('', '## App items with no price on the default list', '');
  if (def) for (const a of appItems) { const k = itemKey(a.description, a.unit); if (!table.lists[def.code].items[k]) { const any = lists.filter(([, L]) => L.items[k]).map(([c]) => c); S.push(`- ${a.key}: ${a.description} (${a.unit})${any.length ? ' - on ' + any.slice(0, 4).join(', ') : ' - on no list'}`); } }
  S.push('', '## Frequent insurer roof items the app does not carry (candidates for tools/prices/app-items.json)', '');
  const freq = new Map();
  for (const e of est.filter((x) => x.sourceKind === 'insurer')) for (const k of new Set(e.rows.filter((r) => !r.custom).map((r) => itemKey(r.description, r.unit)))) freq.set(k, (freq.get(k) || 0) + 1);
  const roofy = /roof|shingle|felt|underlay|flashing|drip|valley|ridge|hip|vent|starter|sheathing|deck|steep|gutter|exhaust|pipe jack|chimney|skylight|cornice|tear off|dumpster|haul|satellite|solar|ice & water|re-nail|mastic|sealant/i;
  for (const [k, n] of [...freq].sort((a, b) => b[1] - a[1])) if (n >= 5 && !appKeys.has(k) && roofy.test(k)) S.push(`- ${k.replace('|', ' (')}) - ${n} insurer estimates`);
  fs.writeFileSync(path.join(PRIV, 'summary.md'), S.join('\n') + '\n');

  if (!CHECK_ONLY) {
    const src = est.filter((e) => e.sourceKind === 'web').length ? 'and public web estimates that name their price list' : '';
    fs.writeFileSync(APP, appPricesJs(table, appItems, { generated: new Date().toISOString().slice(0, 10), defaultCode: def && def.code, sources: src }));
  }
  return { files: files.length, rows: rows.length, estimates: est.length, table, match, def };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = refresh();
  console.log(`${r.files} texts, ${r.rows} lines, ${r.estimates} estimates, ${Object.keys(r.table.lists).length} price lists; default ${r.def && r.def.code}`);
  const t = r.match.total;
  console.log(`match check (insurer lines exact to the cent): all lines before ${t.beforeExact}/${t.lines}, after ${t.afterExact}/${t.lines} (leave-one-out), ${t.afterInSample} in-sample; estimate items before ${t.estBeforeExact}/${t.estLines}, after ${t.estAfterExact}/${t.estLines}, ${t.estAfterInSample} in-sample`);
  console.log(`details: ${path.relative(ROOT, path.join(PRIV, 'summary.md'))}${CHECK_ONLY ? '' : '; wrote ' + path.relative(ROOT, APP)}`);
}
