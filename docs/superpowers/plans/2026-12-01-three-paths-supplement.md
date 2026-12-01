# Three Estimate Paths and Supplement Path Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Start every job from one of three paths (cash quote, insurance Xactimate, supplement); the supplement path reads the carrier's estimate PDF in the browser, finds what is missing against the measured roof, shows the CompanyCam photos, takes Claude's photo-based items, and prints a supplement in the company layout.

**Architecture:** Plain browser scripts like the rest of the app (classic `<script>` files exposing globals; Node tests load them with `vm`). The Xactimate line reader moves out of the price agent into a shared browser-safe file; a new rules file turns carrier lines + measured roof into S lines; the existing estimate page builder in `xactimate.js` gains a supplement mode. CompanyCam is called straight from the browser with the owner's token.

**Tech Stack:** Vanilla JS, vendored pdf.js (`vendor/pdfjs/pdf.mjs`), html2canvas + jsPDF (existing `htmlToPDF`), Playwright for browser tests, Node 24 `node:test`/`assert`.

**Spec:** `docs/superpowers/specs/2026-12-01-three-paths-supplement-design.md`

## Global Constraints

- No customer document, address, name, claim number or photo in the repo, a commit message or a test fixture; fixtures are made up.
- Estimator and signature: "Diversity Contracting LLC" only; never the owner's name or a license number.
- Never a made-up price or quantity: carrier, price list (`xactimate-prices.js`), measured roof, or a price the owner typed.
- An S line adds only the difference over the carrier's line; it never repeats a carrier line.
- Short items: separate S line, carrier's own printed unit price for that item.
- Waste: 15% when hip length > half of (hip + ridge + rake) length, else the report's recommended waste; the higher applies; round up to 1/3 SQ.
- O&P 10% + 10% on every line (carrier and S) only when the job has 2+ trades (definition in the spec); owner can override in the panel.
- Unpriced S line: owner types the price once; saved in `localStorage['rm.supPrices']`; printed note "Contractor price, verify against <list>."
- CompanyCam token in `localStorage['rm.companycam']` only; never in a PDF, packet, log or commit.
- Layout is the company layout already in `xactimate.js` (company block, areas, DWELLING / ORDINANCE AND LAW, summaries, recap by room).

## Review Focus

1. Image-only (scanned) carrier PDF with no text layer: the app says it cannot read text and asks for the text PDF; nothing crashes, no lines invented. (Task 2 test.)
2. Carrier estimate that already carries O&P: carrier lines are restated with their printed O&P; the app never adds O&P on top of it. (Task 3 test.)
3. Carrier PDF uploaded before the roof is measured: carrier lines show; the rules wait and say "Measure the roof to compare". (Task 7 test.)
4. CompanyCam token wrong or expired (HTTP 401) or no project for the address: a plain message, the rest of the path works. (Task 5 test.)
5. Unit mismatch between a carrier line and the measured quantity (e.g. shingles in SF, drip edge in EA): no S line from a converted guess; the item is listed as "check by hand". (Task 3 test.)

---

### Task 1: Shared Xactimate estimate reader (browser-safe)

**Files:**
- Create: `estimate-reader.js` (classic script, no imports; sets `globalThis.EstimateReader`)
- Modify: `tools/prices/extract-prices.mjs` (load `estimate-reader.js` through `vm`, re-export the same API; keep `fingerprint`, `extractAll`, `readTextFiles` and the CLI here)
- Test: `tools/prices/prices.test.mjs` (existing, must stay green), `bench/estimate-reader-test.mjs` (new)

**Interfaces:**
- Produces: `EstimateReader.parsePriceList(code)`, `EstimateReader.normDesc(s)`, `EstimateReader.extractEstimate(text, opts)` — same results as today.
- Produces: `EstimateReader.readCarrierEstimate(text) -> { meta: { priceList, carrier, claim, policy, dateOfLoss, estimateDate, deductible, rcv, hasOP }, areas: [{ name, lines: [Line] }] }`, `Line = { n, description, quantity, unit, unitPrice, tax, op, rcv, deprec, acv, custom }`.

- [ ] **Step 1:** Write `bench/estimate-reader-test.mjs` on a made-up two-area estimate text (House Roof with lines 1–6, Flat Roof with lines 7–8, "Totals: House Roof", "Totals: Flat Roof", summary with "Replacement Cost Value $X" and "Less Deductible (2,500.00)"). Assert: two areas named `House Roof` and `Flat Roof`; line 3 `{ quantity: 14.33, unit: 'SQ', unitPrice: 274.19, deprec: 881.01, acv: 3992.54 }`; `meta.rcv` and `meta.deductible === 2500`; `meta.hasOP === true` when the column header has O&P.
- [ ] **Step 2:** Run `node bench/estimate-reader-test.mjs` — fails (`EstimateReader` undefined).
- [ ] **Step 3:** Move the pure functions into `estimate-reader.js`; add `readCarrierEstimate` (area of a line = the name on the next "Totals: <name>" line after it; deprec and ACV read from the columns after RCV when the header has DEPREC./ACV); make `extract-prices.mjs` load it with `vm.runInContext` and re-export.
- [ ] **Step 4:** Run `node bench/estimate-reader-test.mjs` and `node --test tools/prices/prices.test.mjs` — both pass; `node tools/prices/refresh.mjs --check` prints the same match-check counts as before (1597/2286 leave-one-out).
- [ ] **Step 5:** Commit.

### Task 2: Carrier PDF to layout text in the browser

**Files:**
- Create: `pdf-text.mjs` (ES module; uses `vendor/pdfjs/pdf.mjs` like `pdf-import.mjs`)
- Create: `tools/dev/fixtures/carrier-estimate-sample.html` (made-up carrier estimate in Xactimate print layout, two areas, O&P column)
- Create: `tools/dev/carrier-pdf-test.mjs` (Playwright: prints the fixture HTML to PDF with `page.pdf`, uploads it to the app, reads it back)
- Create: `tools/dev/carrier-parity.mjs` (local only: for every PDF in `bench/private/email/raw/` that `extract-prices` reads as an insurer estimate, compare browser-read lines with the `pdftotext` lines; prints counts; never writes into the repo)

**Interfaces:**
- Produces: `pdfToLayoutText(file: File) -> Promise<string>` (lines rebuilt from pdf.js text items: same baseline within 2 pt → one line, items sorted by x, gaps turned into spaces at the font's average character width); throws `Error('This PDF has no readable text. Upload the PDF from Xactimate, not a scan.')` when no page has text.

- [ ] **Step 1:** Write `tools/dev/carrier-pdf-test.mjs`: fixture → PDF → `pdfToLayoutText` → `EstimateReader.readCarrierEstimate`; assert the same areas, line count and line 3 values as Task 1. Second case: a PDF made of one page image only → the "no readable text" error.
- [ ] **Step 2:** Run `node tools/dev/carrier-pdf-test.mjs` — fails (module missing).
- [ ] **Step 3:** Implement `pdfToLayoutText`; load `pdf-text.mjs` and `estimate-reader.js` in `index.html`.
- [ ] **Step 4:** Run the test — passes. Run `node tools/dev/carrier-parity.mjs` locally and record in the commit message only the counts (lines read the same / total); fix the line rebuild until ≥ 95% of lines match.
- [ ] **Step 5:** Commit.

### Task 3: Supplement rules (carrier lines vs measured roof)

**Files:**
- Create: `supplement.js` (classic script; global functions)
- Test: `bench/supplement-rules-test.mjs` (Node, `vm`, made-up inputs)

**Interfaces:**
- Consumes: `readCarrierEstimate` result (Task 1); measured quantities shaped like `xmScope().meas` plus `t.byType`, `t.flat`, `t.recWaste`, year built; `xmListPrice(key, list)` from `xactimate.js` for price-list prices.
- Produces: `supFind(carrier, measured, opts) -> { sLines: [SLine], handCheck: [{ description, why }], trades: string[], op: boolean }`, `SLine = { key, area, section: 'dwelling'|'ol', description, quantity, unit, unitPrice, priceSource: 'carrier'|'list'|'list-other-month'|'typed'|null, reason }`; `supTrades(lines) -> string[]`.

- [ ] **Step 1:** Write `bench/supplement-rules-test.mjs` with one case per rule from the spec, each asserting quantity, unit price source and the reason text naming the arithmetic:
  - hip roof, carrier 14.33 SQ shingles on 13.45 SQ measured → S line `1.34 SQ` "(additional waste to 15%, hip roof)" at the carrier's 274.19;
  - carrier drip edge 120 LF, measured eaves + rakes 149 LF → S line 29 LF at the carrier's drip edge price;
  - no roofing cement line → S `149 LF` with "FBC R905.2.8.5";
  - no re-nail, year built 1985 → S under `ol` = measured area with "FBC Existing Building 706.7.1"; year 2005 → no line;
  - measured flat 611.94 SF, carrier no flat lines → S remove + install modified bitumen 6.12 SQ and re-nail 611.94 SF in area "Flat Roof (Low Slope)";
  - carrier replaces 3 pipe jacks, no prime & paint → S 3 EA;
  - carrier line already equal to measured → no S line (no duplicate);
  - carrier shingles in SF → no S line, `handCheck` entry (Review Focus 5);
  - carrier with O&P column → `op` stays false and carrier O&P amounts are kept (Review Focus 2);
  - trades: roofing + drywall + painting lines → `op: true`; roofing + general demolition + permits → `op: false`.
- [ ] **Step 2:** Run `node bench/supplement-rules-test.mjs` — fails.
- [ ] **Step 3:** Implement `supFind` / `supTrades` in `supplement.js`; carrier items matched by `normDesc` against the `XM_PRICE_ITEMS` descriptions (and the 3-tab / laminated variants); reasons written in the reference style (what the carrier wrote, what the measurement or code shows, the arithmetic).
- [ ] **Step 4:** Run the test — passes.
- [ ] **Step 5:** Commit.

### Task 4: Supplement document (company layout with S column and reconciliation)

**Files:**
- Modify: `xactimate.js` (supplement mode of the page builders)
- Test: `tools/dev/supplement-doc-test.mjs` (Playwright, offline job, made-up carrier result)

**Interfaces:**
- Consumes: `readCarrierEstimate` (Task 1), `supFind` (Task 3).
- Produces: `xmBuildSupplementHTML(carrier, sup, opts) -> { html, totals: { rcv, carrierRcv, requested, netRecovered } }`; `xmSupplementPDF(carrier, sup)` (download via the existing `htmlToPDF`).

- [ ] **Step 1:** Write `tools/dev/supplement-doc-test.mjs`: build from a made-up carrier result and two S lines; from the PDF text assert: "THIS ESTIMATE IS A SUPPLEMENT TO THE CARRIER'S ESTIMATE DATED", the S marker before the two added line numbers only, each S line's reason under it, carrier lines at carrier prices, "Supplement Reconciliation" with `requested === rcv - carrierRcv` to the cent, "Lines marked S that are not priced in the carrier estimate: contractor price, verify against <list>." when a typed price is used, company block on every page, no page text overlaps (pdftotext word boxes).
- [ ] **Step 2:** Run it — fails.
- [ ] **Step 3:** Implement: carrier areas kept in order, S lines placed in their area (new area appended when the carrier has none), S column, O&P on all lines when `sup.op`, reconciliation block after the summaries, cover paragraph and "Carrier Estimate" date.
- [ ] **Step 4:** Run it — passes; `node tools/dev/estimate-text-test.mjs` still passes.
- [ ] **Step 5:** Commit.

### Task 5: CompanyCam photos

**Files:**
- Create: `companycam.js` (classic script)
- Test: `bench/companycam-test.mjs` (Node, `vm`, mocked `fetch`)

**Interfaces:**
- Produces: `ccToken() / ccSetToken(t)`; `ccFindProject(address) -> Promise<{ id, name, address } | null>` (GET `https://api.companycam.com/v2/projects?query=<street line>`, best match by house number + street); `ccPhotos(projectId, page = 1) -> Promise<[{ id, thumb, large, capturedAt, tags }]>` (GET `/v2/projects/{id}/photos?per_page=50&page=`); errors: `CC_NO_TOKEN`, `CC_UNAUTHORIZED` (401), `CC_HTTP`.

- [ ] **Step 1:** Test with mocked fetch: header `Authorization: Bearer <token>`; two projects returned, the one with the same house number chosen; 401 → `CC_UNAUTHORIZED`; empty list → `null`; the token never appears in any returned object or thrown message.
- [ ] **Step 2:** Run — fails.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run — passes.
- [ ] **Step 5:** Commit.

### Task 6: Claude handoff and typed prices

**Files:**
- Modify: `supplement.js`
- Test: `bench/supplement-rules-test.mjs` (add cases)

**Interfaces:**
- Produces: `supPacket(job) -> string` (plain-text prompt: address, CompanyCam project id, carrier lines, measured quantities, draft S lines, the JSON reply shape, instruction to use the CompanyCam connector and the diversity-supplement skill; no token, no photo bytes); `supClaudeURL(packet) -> string` (`https://claude.ai/new?q=` + encoded packet when ≤ 7000 chars, else `https://claude.ai/new` and the packet goes to the clipboard); `supImportClaude(jsonText) -> { items: [SLine], errors: string[] }` (fields `description, quantity, unit, area, reason, photoIds, unitPrice?`; rejects items without reason or quantity); `supPrice(desc, unit)` / `supSetPrice(desc, unit, price)` on `localStorage['rm.supPrices']`.

- [ ] **Step 1:** Add tests: packet contains the carrier line count and no string equal to the stored CompanyCam token; long packet → bare URL; import of a valid and an invalid item → one item, one error; typed price saved and returned for the same normalized description + unit.
- [ ] **Step 2:** Run — fails.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run — passes.
- [ ] **Step 5:** Commit.

### Task 7: Three-path start and the Supplement panel

**Files:**
- Modify: `index.html` (three path buttons at the top of the property panel; new `<details class="panel" id="panelSup">` with: PDF upload, carrier summary, S line table with price inputs, "check by hand" list, trades + O&P override, CompanyCam token field and photo grid, "Check photos with Claude", "Add Claude's items" textarea, "Download supplement PDF")
- Modify: `cashpath.js` (path buttons: Cash keeps today's behaviour; Insurance opens `#panelXm`; Supplement opens `#panelSup`)
- Create: `supplement-ui.js` (panel wiring)
- Test: `tools/dev/supplement-ui-test.mjs` (Playwright, offline job + fixture PDF + mocked CompanyCam via `page.route`)

**Interfaces:**
- Consumes: everything above.
- Produces: `window.supState = { carrier, sup, photos, project }`.

- [ ] **Step 1:** Test: choose Supplement → panel opens; upload fixture PDF before any roof → carrier lines shown and "Measure the roof to compare" (Review Focus 3); load the offline job → S lines appear; type a price for the unpriced line → it persists after reload; mocked CompanyCam returns one project and 3 photos → 3 thumbnails; mocked 401 → "CompanyCam did not accept the token" and the rest still works (Review Focus 4); paste Claude JSON → added items listed; Download → PDF bytes with "Supplement Reconciliation"; the three path buttons visible at 390 px width.
- [ ] **Step 2:** Run — fails.
- [ ] **Step 3:** Implement the panel and buttons in the existing sidebar style.
- [ ] **Step 4:** Run — passes; `node tools/dev/one-button-report-test.mjs` and `node tools/dev/pdf-ui-test.mjs` still pass.
- [ ] **Step 5:** Commit.

### Task 8: CI and wrap-up

**Files:**
- Modify: `.github/workflows/tests.yml` (add `bench/estimate-reader-test.mjs`, `bench/supplement-rules-test.mjs`, `bench/companycam-test.mjs` to the bench step; `tools/dev/carrier-pdf-test.mjs`, `tools/dev/supplement-doc-test.mjs`, `tools/dev/supplement-ui-test.mjs` to the browser step)
- Modify: `docs/RELEASE_RECORD.md` (one entry)

- [ ] **Step 1:** Run the whole CI list locally (every command in `tests.yml`) — all pass.
- [ ] **Step 2:** Build one supplement from a real carrier PDF in `bench/private` (private, not committed) and compare page by page with the reference supplement; fix layout differences.
- [ ] **Step 3:** Commit and push to `fix/autotrace-accuracy`; merge only on the owner's "merge".
