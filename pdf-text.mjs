// pdf-text.mjs - the carrier's estimate PDF to text lines laid out like `pdftotext -layout`, in the browser (the PDF
// never leaves it). estimate-reader.js reads those lines; it was built on pdftotext output, so the rebuild keeps
// what it relies on: one text line per printed line, items in reading order, and columns separated by runs of spaces
// whose length follows the gap on the page.
import './pdf-polyfills.mjs';
import * as pdfjs from './vendor/pdfjs/pdf.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.mjs', import.meta.url).href;
const asset = (name) => new URL('./vendor/pdfjs/' + name + '/', import.meta.url).href;

export const NO_TEXT = 'This PDF has no readable text. Upload the PDF from Xactimate, not a scan.';

// one page's text items -> layout lines. Items on the same baseline (within 2 pt) make one line; each item starts at
// the column its x position gives at the page's typical character width, with at least one space between items.
export function layoutLines(items) {
  const its = items.filter((t) => t.str && t.str.trim()).map((t) => ({ s: t.str, x: t.transform[4], y: t.transform[5], w: t.width, h: Math.abs(t.transform[3]) || 10 }));
  if (!its.length) return [];
  const widths = its.filter((t) => t.s.length >= 3 && t.w > 0).map((t) => t.w / t.s.length).sort((a, b) => a - b);
  const cw = widths.length ? widths[Math.floor(widths.length / 2)] : 5;
  its.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const t of its) { const r = rows.find((q) => Math.abs(q.y - t.y) <= 2); if (r) r.items.push(t); else rows.push({ y: t.y, items: [t] }); }
  rows.sort((a, b) => b.y - a.y);
  const x0 = Math.min(...its.map((t) => t.x));
  return rows.map((r) => {
    let line = '';
    for (const t of r.items.sort((a, b) => a.x - b.x)) {
      const col = Math.round((t.x - x0) / cw);
      if (line.length && line.length >= col) line += ' '; else line += ' '.repeat(Math.max(0, col - line.length));
      line += t.s;
    }
    return line.replace(/\s+$/, '');
  });
}

// File -> layout text, pages separated by form feeds (as pdftotext prints them)
export async function pdfToLayoutText(file) {
  if (!file || file.size > 16 * 1024 * 1024) throw Error('Choose a PDF smaller than 16 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') throw Error('This file is not a PDF.');
  const task = pdfjs.getDocument({ data: bytes, isEvalSupported: false, enableXfa: false, useSystemFonts: false, disableAutoFetch: true, disableStream: true, cMapUrl: asset('cmaps'), cMapPacked: true, standardFontDataUrl: asset('standard_fonts') });
  try {
    const doc = await task.promise; const pages = [];
    for (let p = 1; p <= Math.min(doc.numPages, 80); p++) { const page = await doc.getPage(p); const tc = await page.getTextContent(); pages.push(layoutLines(tc.items).join('\n')); }
    if (!pages.some((t) => t.trim())) throw Error(NO_TEXT);
    return pages.join('\n\f');
  } catch (e) { if (e.message === NO_TEXT) throw e; throw Error(e && e.name === 'PasswordException' ? 'This PDF is password protected. Upload an unlocked copy.' : (e && e.message) || 'The PDF could not be read.'); }
  finally { void task.destroy(); }
}
