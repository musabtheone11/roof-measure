# Three estimate paths, with a supplement path that reads the adjuster's PDF and CompanyCam

Date: 2026-12-01. Owner's decisions in this conversation are marked **(owner)**; everything else is the builder's
proposal, marked **(proposal)**.

## Why

The owner wants the Roof Measure app to produce every document the company sends after a roof is measured, in the
company's own format, without retyping: a cash quote for retail jobs, an insurance estimate in Xactimate layout, and a
supplement when the carrier's estimate leaves things out. Today the app has the first two only partly (a Cash button
that hands the measurements to the separate cash builder in `cash/`, and the insurance estimate in `xactimate.js`). The
supplement is done by hand in Claude with the `diversity-supplement` skill. The company supplement the owner uploaded on 1 Dec 2026
(the reference supplement; kept private, not in the repo) is the reference for how a supplement must look and read.

## What the owner sees

At the start, three paths **(owner)**:

1. **Roof report + cash quote** - measure, roof report, then a priced retail quote. Format: the cash quote the owner will
   upload next. Until then the existing Cash button (cash builder in `cash/`) stays as is.
2. **Insurance (Xactimate)** - measure, roof report, then the insurance estimate in the company layout (done on branch
   `fix/autotrace-accuracy`, commit e0333c2: company block, House Roof / Flat Roof areas, DWELLING / ORDINANCE AND LAW,
   summaries, recap by room).
3. **Supplement** - measure the roof, upload the carrier's estimate PDF, the app finds what is missing, links the
   CompanyCam project for the address if one exists, and produces a supplement in the reference layout.

```
 [ Roof report + cash quote ]  [ Insurance (Xactimate) ]  [ Supplement ]
```

Each path starts from an address and the same measuring step; the choice decides which document panel opens and which
PDF the main button makes **(proposal)**.

## Supplement path (approach C, owner's pick)

Split of the work **(owner: option C)**:

- **In the app, instant, no AI cost:**
  1. Upload the carrier's estimate PDF. The app reads it in the browser (pdf.js text with positions, rebuilt into
     layout lines) with the same line reader as the price agent (`tools/prices/extract-prices.mjs` `extractEstimate`,
     made loadable in the browser without its Node-only file code). It keeps: price list code, carrier, claim/policy
     numbers, dates, deductible, every line (number, description, qty, unit, unit price, tax, O&P, RCV, deprec, ACV)
     grouped by area/room, and the carrier's RCV total.
  2. Compares the carrier's roof lines with the measured roof and the roof checklist (below) and drafts the missing or
     short items as **S** lines, each with a one-to-three sentence reason in the reference style (what the carrier wrote,
     what the measurement or code shows, the arithmetic).
  3. Shows the CompanyCam photos for the address. The app calls the CompanyCam API (v2, `api.companycam.com`, CORS open
     to browsers, checked 1 Dec 2026) with an access token the owner saves in the app like the Google key (stored in
     the browser only, never in the repo or a PDF). Project found by address search; photos shown as thumbnails with
     their dates and tags. No project: the path still works, the photo step says so.
- **In Claude, on request:** a "Check photos with Claude" button builds a job packet (address, CompanyCam project id,
  the carrier's lines, the measured quantities, the draft S lines, no photos embedded) and opens Claude with it, where
  the CompanyCam connector and the `diversity-supplement` skill review the photos and return added items in a fixed
  JSON shape. The owner pastes that JSON back into the app ("Add Claude's items"); each item keeps its reason and the
  photo ids it cites **(proposal)**.

### Roof checklist the app applies (from the reference supplement and the diversity-supplement skill)

Each rule compares the carrier's quantity with the measured one and only adds the difference:

Scope of the comparison **(builder's call)**: every roof item the insurance estimate already prices (`xmScope`: tear-off,
second layer, steep and high charges, shingles, underlayment, sealed deck, drip edge, starter, sealant, valley, ice and
water, step and wall flashing, chimney, pipe jacks and vents, ridge vent, ridge cap, mastic, haul-off, permit) plus the
rules below. Roof areas are compared on the carrier's roof totals against the whole measured roof; S lines go in the
carrier's main roof area (a detached structure on Other Structures is left to the owner or Claude's review).
A short item becomes a separate S line for the difference only, described like the carrier's line with the reason in
brackets (e.g. "(additional waste to 15%, hip roof)"), priced at the carrier's own printed unit price for that item.

- Shingle waste: carrier shingle SQ vs measured SQ x waste, rounded up to the bundle (1/3 SQ); add the difference as a
  separate S line. Waste is 15% when hips are more than half of the roof's hip + ridge + rake length, otherwise the
  roof report's recommended waste; the higher of the two applies **(builder's call)**.
- Drip edge, starter, ridge cap, valley metal / ice and water, step flashing, wall flashing: vs the measured eaves,
  rakes, hips + ridges, valleys, step and wall lengths.
- Roofing cement at drip edge (FBC R905.2.8.5) = drip edge LF, when absent.
- Re-nailing of roof sheathing (FBC-EB 706.7.1) under ORDINANCE AND LAW = measured roof area, when the house predates
  2002 or the year is unknown, when absent.
- Flat / low-slope section measured but not scoped: remove + install modified bitumen and its re-nailing, as its own
  "Flat Roof (Low Slope)" area.
- Prime and paint roof jacks and vents the carrier replaces, when absent.
- Like-kind shingle: keep the carrier's shingle type (3-tab stays 3-tab).
- O&P (lines and cover paragraph) when the job has multiple trades; see Pricing.

Interior items (PVA, paint, antimicrobial, containment, smoke detectors, cleaning, second dumpster) come from Claude's
photo review, not from app rules, since the app cannot see interior damage **(proposal)**.

### Pricing

- Carrier lines: restated at the carrier's own quantities and unit prices **(reference)**.
- S lines: the carrier's price list (price agent table) when it has the item; otherwise the nearest month on file with a
  note; otherwise the owner types the price in the app the first time, and the app remembers it for that item (saved
  in the browser) and prints it as "contractor price, verify against <list>" **(owner: option a)**. Never a made-up
  price; a line with no price yet is listed in the panel until the owner types one.
- Overhead and profit (10% + 10%, on every line including the carrier's, with the O&P basis paragraph on the cover)
  switch on when the job has multiple trades **(owner)**. Builder's definition **(builder's call)**: the carrier's and
  the S lines together fall in two or more trade categories, counting roofing, drywall, insulation, painting, flooring,
  ceiling/acoustic, electrical, HVAC, plumbing, framing, gutters and similar, and not counting general demolition,
  debris removal, cleaning, contents, permits and fees. The panel shows the trades found and lets the owner override.

### Output (reference layout)

Same pages as the insurance estimate, plus:
- Cover paragraph "THIS ESTIMATE IS A SUPPLEMENT TO THE CARRIER'S ESTIMATE DATED ...", price list line naming the
  carrier's list, "Carrier Estimate" date.
- An **S** column before the line number; added/revised lines marked S with the italic reason under them.
- The carrier's areas and rooms kept as they are (roof areas, interior rooms, debris removal).
- After the summaries: **Supplement Reconciliation** (this RCV, less the carrier's RCV, supplement requested, net
  claim if depreciation is recovered, prior payment).
- Footer note: "Lines marked S that are not priced in the carrier estimate: contractor price, verify against <list>."

## Goals

- One upload and a few minutes produce a supplement the owner can send, matching the reference layout.
- Every added line traces to a carrier quantity, a measurement, a code section or a photo.
- Works without CompanyCam (no token or no project) and without Claude (app checklist only).

## Non-goals

- No automatic sending to carriers, no CompanyCam writes, no photo upload anywhere.
- No change to the cash builder in `cash/` until the owner's cash quote format arrives.
- No interior measuring in the app.

## Anti-goals (a failure even if it runs)

- A price or quantity that is not from the carrier, the price list, the measured roof or a typed entry.
- The owner's name or license number on a supplement (estimator is "Diversity Contracting LLC" only).
- Customer documents, photos or claim numbers committed to the repo or sent to a model without the owner's go-ahead.
- Duplicating a carrier line (an S line only adds the difference).

## Constraints

- Static site on GitHub Pages; all parsing in the browser. CompanyCam token and Google key in localStorage only.
- Tests run in CI without customer data: a made-up carrier estimate fixture (text and PDF) in the repo.
- The app's existing review gate and report status stay as they are.

## Approaches considered

- **A. All in the app** - the app also reads the photos through an AI model (APInex). Rejected: photo reading in a
  browser needs the APInex key in the page and costs per photo; Claude does it better with the connector.
- **B. All in Claude** - the app only measures; the supplement is built in Claude. Rejected: the measured-roof comparison
  and the layout already live in the app and run instantly.
- **C. Split (chosen by the owner)** - app does PDF reading, measured comparison, checklist, layout and photo display;
  Claude does the photo review on request.

## Checks

- CI: a made-up carrier estimate (text and PDF) in the repo exercises the browser PDF reader, every rule and the layout.
- Locally, never committed: the browser reader is run against the adjuster estimates already in `bench/private/` and its
  lines compared with the price agent's `pdftotext` reading of the same files (parity), before the feature is trusted.
- The reference supplement (private) is the visual check for the layout.

## Left to the builder

- Exact UI of the three-path start (buttons vs tabs) within the current sidebar style.
- pdf.js version (pinned, from cdnjs) and the line-rebuild tolerance.
- The JSON shape for Claude's items (fields: description, qty, unit, area/room, reason, photo ids).
- How many CompanyCam photos to show (paging) and thumbnail size.
