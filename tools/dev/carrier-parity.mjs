// Local only (private PDFs, nothing written to the repo): the app's in-browser carrier PDF reader (pdf-text.mjs +
// estimate-reader.js) against the price agent's pdftotext reading of the same insurer estimates. Prints counts only.
//   node tools/dev/carrier-parity.mjs [--dir bench/private/email/raw] [--max 60]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { start } from './serve.mjs';
import { extractEstimate } from '../prices/extract-prices.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const dir = path.resolve(arg('dir', 'bench/private/email/raw')), max = +arg('max', 60);
const key = (l) => `${l.n}|${l.quantity}|${l.unit}|${l.unitPrice}|${l.total}`;
const pdfs = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.pdf')).sort();
const picked = [];
for (const f of pdfs) {
  if (picked.length >= max) break;
  let text; try { text = execFileSync('pdftotext', ['-layout', path.join(dir, f), '-'], { maxBuffer: 64 << 20 }).toString(); } catch { continue; }
  const ex = extractEstimate(text);
  if (ex.meta.sourceKind === 'insurer' && ex.lines.length >= 5) picked.push({ f, ref: ex.lines });
}
const srv = await start(8133); const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let same = 0, total = 0, files = 0, extra = 0; const worst = [];
try {
  const page = await browser.newPage(); await page.goto('http://localhost:8133/tools/dev/fixtures/carrier-estimate-sample.html'); await page.addScriptTag({ url: '/estimate-reader.js' });
  for (const p of picked) {
    const bytes = fs.readFileSync(path.join(dir, p.f));
    const got = await page.evaluate(async (b) => { const { pdfToLayoutText } = await import('/pdf-text.mjs'); try { const t = await pdfToLayoutText(new File([new Uint8Array(b)], 'x.pdf')); return JSON.parse(JSON.stringify(EstimateReader.extractEstimate(t).lines)); } catch (e) { return { error: e.message }; } }, Array.from(bytes));
    files++; total += p.ref.length;
    if (got.error) { worst.push([0, p.ref.length]); continue; }
    const g = new Set(got.map(key)); const r = new Set(p.ref.map(key)); let s = 0; for (const k of r) if (g.has(k)) s++;
    same += s; extra += [...g].filter((k) => !r.has(k)).length; worst.push([s, p.ref.length]);
  }
} finally { await browser.close(); srv.close(); }
worst.sort((a, b) => a[0] / a[1] - b[0] / b[1]);
console.log(`carrier parity: ${files} insurer estimates, ${same}/${total} lines read the same (${(100 * same / Math.max(1, total)).toFixed(1)}%), ${extra} extra lines; worst files: ${worst.slice(0, 5).map(([s, t]) => s + '/' + t).join(', ')}`);
