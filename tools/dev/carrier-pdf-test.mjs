// The supplement path reads the carrier's estimate PDF in the browser: pdf-text.mjs rebuilds layout lines from the
// PDF's text, estimate-reader.js reads them. A made-up carrier estimate (tools/dev/fixtures/carrier-estimate-sample.html)
// is printed to PDF here and must read back to the same areas and lines as the text fixture; a PDF that is only a
// page image must give the "no readable text" message, never invented lines.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { start } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = 8131; const srv = await start(port);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${port}/tools/dev/fixtures/carrier-estimate-sample.html`);
  const pdf = await page.pdf({ format: 'Letter' });
  const img = await browser.newPage();
  await img.setContent('<canvas id="c" width="600" height="300"></canvas><script>const g=document.getElementById("c").getContext("2d");g.fillStyle="#333";g.fillRect(20,20,400,200);</script>');
  const imgPdf = await img.pdf({ format: 'Letter' });
  // H3: iPhones before iOS 17.4 have no Promise.withResolvers, which pdf.js 6 uses
  await page.evaluate(() => { delete Promise.withResolvers; });
  await page.addScriptTag({ url: '/estimate-reader.js' });
  const res = await page.evaluate(async ([a, b]) => {
    const { pdfToLayoutText } = await import('/pdf-text.mjs');
    const file = (bytes, name) => new File([new Uint8Array(bytes)], name, { type: 'application/pdf' });
    const text = await pdfToLayoutText(file(a, 'carrier.pdf'));
    const C = EstimateReader.readCarrierEstimate(text);
    let imgError = null; try { await pdfToLayoutText(file(b, 'scan.pdf')); } catch (e) { imgError = e.message; }
    return { C: JSON.parse(JSON.stringify(C)), imgError };
  }, [Array.from(pdf), Array.from(imgPdf)]);
  const C = res.C;
  assert.deepEqual(C.areas.map((a) => a.name), ['House Roof', 'Flat Roof']);
  assert.deepEqual(C.areas.map((a) => a.lines.map((l) => l.n)), [[1, 2, 3, 4, 5, 6], [7, 8]]);
  const l3 = C.areas[0].lines[2];
  assert.deepEqual([l3.quantity, l3.unit, l3.unitPrice, l3.tax, l3.op, l3.rcv, l3.deprec, l3.acv], [14.33, 'SQ', 274.19, 132.15, 812.26, 4873.55, 881.01, 3992.54]);
  assert.equal(l3.description, '3 tab - 25 yr. - comp. shingle roofing - w/out felt');
  assert.equal(C.meta.priceList, 'FLJA8X_OCT26'); assert.equal(C.meta.claim, 'TEST-12345'); assert.equal(C.meta.deductible, 2500); assert.equal(C.meta.rcv, 9584.27);
  assert.equal(res.imgError, 'This PDF has no readable text. Upload the PDF from Xactimate, not a scan.');
  console.log('carrier PDF: printed made-up estimate read back in the browser (2 areas, 8 lines, claim fields); image-only PDF refused');
} finally { await browser.close(); srv.close(); }
