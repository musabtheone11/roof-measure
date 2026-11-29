---
name: roof-sketch-layout
description: Lay out and verify roof sketches, scaled roof plans and their keyed schedules (axonometric, plan, dimensions, key tags, hatching, detail sheets) so they print legibly at 100% and every number on the drawing is traceable and exact. Use when drawing or reviewing a roof measurement report sheet, a takeoff diagram or a plan with keyed edges, and whenever a sketch "looks off", labels overlap, the scale is doubtful, a dimension does not match the schedule, or part of the roof is hidden, estimated or unsupported.
---

# Roof sketch layout

A roof drawing is a measurement document first and a picture second. Every rule below protects one of two
things: the reader must be able to read it at print size, and nothing on it may claim more than was measured.

## 1. What "accurate" means on the sheet

- **One geometry, many views.** The plan, the axonometric, the dimensions and the schedules are generated from
  the same facet and line records. Never re-draw a roof from a different source for a different sheet.
- **Never draw a prettier outline than the one that is measured.** A straighter, squarer outline is made in the
  tracer, where it changes the plan, the 3D view and every number together and has to pass the accuracy gates;
  the drawing code never straightens, squares or drops a line. Turning the whole plan on the sheet is framing,
  not geometry: lengths, angles and areas are untouched.
- **Plan lengths are horizontal; line lengths are true.** A dimension line on the plan shows the horizontal
  (plan) length. Rakes, hips and valleys in the schedule show their true sloped length (plan length x the slope
  factor of the fitted plane, or of the adjoining pitch when no plane was fitted). Say which, on the sheet.
- **Area = plan area x slope factor**, per facet, summed unrounded. Round only when printing a value.
- **Status drives the line style**, never taste: measured = solid; evidence-backed continuation (inferred) =
  dashed and lighter; unresolved line = coarse stipple; hidden / review zone = 45-degree hatch, in no total;
  a cut against an omitted plane in the sketch = dashed edge with a hatched strip.
- **Unsupported stays blank.** A pitch, length or area that was not measured prints as an empty cell, never as 0,
  never as a plausible number. Zero is printed only for a verified absence (a hip roof has 0 ft of valley).
- **Estimates are labelled.** An estimated length carries "est."; an estimated area is reported beside the
  confirmed area with its range, never folded into a single total without saying so.
- **Synthetic models are labelled illustrative** on the drawing itself (caption, status pill and note), and a
  job with no imagery date says so instead of inventing one.
- **Never trace a canopy as roof.** Roof under trees is a review zone until an image without the canopy, a
  second dataset or a site measurement supports it.

## 2. Scale and framing

- Choose the **largest architectural scale that fits** the drawing window with a small padding: 1/4", 3/16",
  1/8", 1" = 10', 3/32", 1" = 12', 1/16", 1" = 20', 1" = 24', 1" = 30', 1/32", 1" = 40', 1" = 50', 1/64" ...
  Never a free ratio. State the scale in words next to the drawing.
- **Square a traced roof to the sheet** (owner's instruction, Nov 2026; this replaces "rotate only when it saves
  14%"). Turn the plan so the building's dominant wall direction runs across the page. The direction is read from
  the outline (eaves and rakes): the busiest direction modulo 90 degrees, refined by the length-weighted median of
  the pieces within 10 degrees of it, so the long walls set the turn and short crooked pieces cannot tilt the
  sheet. Of the two square views take the one that draws at the larger scale (the long side across the page when
  that fits better), then the smaller turn, then the long side across. Under half a degree is no turn.
- **Never turn a sketch reproduced from a source document** unless the job says so (`source.squarePlan`): its
  orientation is part of what is being reproduced.
- **When the plan is turned, say so**: the footnote gives the turn in degrees and its direction, the north arrow
  turns with the plan and points to true north, and the aerial inset and every detail sheet are turned the same
  way (an inset that cannot be turned, such as a Static Maps fallback, is captioned "north up").
- Draw a **two-segment scale bar** (filled, open) with 0 / step / 2 x step ft labels, and print its paper length
  ("bar = 0.63 in at 100%"): that is how a reader checks the print scale with a ruler.
- The window must hold the whole roof, every review zone and every obstruction line. Clip only on detail sheets.
- **Size the plan window from the content below it.** Measure the schedules, notes and evidence paragraphs first
  (in their fonts) and give the drawing what is left: shrink when the content needs the room, keep the compact
  height when the schedule continues on another sheet anyway, grow only when a taller window buys a larger scale.
  Reserve about 26 pt outside the outline for dimension lines when that does not cost a scale step.

## 3. Labels: order and placement

Place in this order, each pass avoiding what is already on the page:
1. **Facet IDs** (solid tags) at the polygon's label point (centroid if inside, else the widest interior span).
2. **Review-zone tags** inside their hatch; if the label point is taken, slide along a grid of interior points.
3. **Dimension lines** (they have one correct place; keys can move, dimensions cannot).
4. **Line labels**, longest line first: the key and the length together, parallel to the line, outside the roof
   first, then shifted along it; where that does not fit, the key alone on a hairline leader 9 to 84 pt away. A
   label is placed only where it fits the window and hits nothing.
- **The outline reads first**: eaves and rakes are the heaviest lines on the sheet (2 pt, near black), ridges
  about half that, hips and valleys lighter and broken. On the overview the length is the dark text and its key
  is smaller and gray beside it; a callout is a key and a hairline, never a framed pill.
- **Key style**: letters per repeated equal edge (E1, H1, R1 ...) when a simple roof yields at most 12 grouped
  rows; two-digit numbers per line otherwise; the document's own references (D1, D2 ...) for a job imported from
  a source sketch.
- **Dry run first.** Place everything on a throwaway page; if more than about a third of the keys would collide,
  draw the overview plan with facet IDs and dimensions only and move every key to detail sheets.
- **Detail sheets**: halves (or quadrants above about 110 lines) with 7% overlap, at the larger scale that fits.
  A key counts as unplaced only when no window had room for it; name those once, on the last detail sheet,
  with "lengths are in the schedule". Nothing may vanish silently.

## 4. Dimensions

- Dimension the **outline runs of 10 ft or more** (eaves and rakes that are measured and not a height break),
  once per structure for equal lengths and directions, outside the roof on the side away from the facet.
- Give **each building an overall width and depth** when its outline is axis-aligned in the view and every
  facet was measured. Skip overall dimensions on sketches from a source document (their D-references are the
  dimensions) and on structures with inferred or unresolved facets.
- The label runs along the dimension line, in a white box, as feet and inches. Keep the strip between the roof
  edge and the dimension line clear of tags.
- **Overview labels are whole feet** (owner's instruction, Nov 2026): on sheet 1 each line's true length is
  printed to the nearest foot (inches under a foot), the footnote says so, and the takeoff lists every key in
  feet and inches and in decimal feet. Detail sheets keep feet and inches. Totals are never built from the
  rounded labels.

## 5. The sheet budget

- Fixed blocks first (header, hero, band, table), then the flexible ones. Measure wrapped text in the font it
  is drawn with before placing it; never assume one line.
- When a sheet is crowded, compress in stages (a one-line waste block, then the shorter footnote wording)
  before holding back a review item; a held-back item is counted on the sheet ("+ 2 more review items").
- Schedules that outgrow a sheet continue on the next; count continuation sheets by drawing them on a
  throwaway page so "n of N" is right on every footer.

## 6. The axonometric

- Projection: 24 degrees round from the plan as it is drawn on sheet 1 (so the view is square to the building,
  seen from above its lower left corner), elevation 32 degrees; depth sort faces back to front. One light above
  the viewer's left shoulder: roof planes 0.58 to 0.90 gray by how they face it, walls lighter than any roof
  plane (0.925 to 0.985), a pale contact shadow on the ground; the silhouette is the heaviest line. Walls and
  shadow only when heights are absolute (fitted planes).
- Size: the illustration takes the room the takeoff sheet has left once the tables, review items and notes are
  counted (up to about 236 pt tall beside the two small tables, stacked); the compact three-column band when
  less than 150 pt is left. It never adds a sheet.
- Heights, in order of trust: fitted planes from the height model; else pitch-derived relative heights
  (caption "illustrative"); else a built-in illustrative model (caption and note say so). Facets without a
  supported height are left out and the cut is hatched; the caption says "Partial".
- Label a face only where the label sits inside it and clear of other labels. Fewer labels beat a cloud.

## 7. Verification, every time

1. Export through the product's real actions (preview, print, download), not a side channel, and confirm the
   three carry identical bytes.
2. Let the build check text over text itself: log every text box (page, string, bounds) while drawing and
   report any two that overlap; the runner fails on one. Then render every page at 100 dpi and read it anyway,
   for what boxes cannot see: tags on dimension lines, a legend or footnote running into a table, labels outside
   the window, a title colliding with a right-aligned note, a north arrow or scale bar dropped onto a dimension.
3. **Callouts match the schedule**: every key on the plan or a detail sheet has exactly one schedule row,
   and every row's key is placed somewhere or named as unplaced.
4. **Scale is exact**: a known plan length L ft must draw at L x 72 / (feet per inch) points; the scale bar
   must measure 2 x step x k points. Check it numerically, not by eye.
5. Grayscale only, US Letter 612 x 792 pt, margins respected, footer with "sheet n of N".
6. Re-run the acceptance fixtures and their expected numbers after any layout change, and the standing design
   check `node bench/sketch-quality-test.mjs`: on fixed synthetic houses it holds the plan squared to the sheet
   within 1 degree, the share of outline length more than 3 degrees off the two wall directions, the count of
   outline pieces under 3 ft, zero text overlaps, and the drawing spanning at least 60% of its window.
7. Write down what was not verified (for example, a print dialog in a headless browser).

## 8. In the Roof Measure app (this repository)

- `roofpdf.js`: `rpDominantAngle` / `rpPlanRotation` (the turn that squares the plan), `rpView` (scale, turn,
  windows in the turned frame), `rpPlanDraw` (facets, zones, lines, labels and callouts; returns labels /
  callouts / missed), `rpKeys` / `rpSchedules`, `rpSheetPlanFirst` (sheet 1: summary strip, plan, inset, legend
  band, footnote, layout record), `rpDetailWindows` / `rpSheetDetail`, `rpSheetTakeoff` / `rpTakeoffNeed` /
  `rpTakeoffFlow` (sheet 2 and its continuation), `rpAxonModel` / `rpAxonCheck` / `rpDrawAxon`,
  `rpTextOverlaps`, `rpBuild` (one turn for the report, probe pass, exact sheet count, layout self-check).
- `autotrace2.js`: the outline itself. `regularizeFootprint` and `splitRuns` put outline runs on the building's
  two wall directions when the pixels support it (`runSupported`, `axisSupported`); `straightenOutline` joins
  runs that meet at shallow turns. A change there is a measurement change: run the engine tests, both synthetic
  benchmark sets and the real reference benchmark before and after.
- `report.js`: one `buildReportPDF()` for Preview, Print and Download (signature cache, fixed creation date).
- The layout self-check returned by `rpBuild` carries `scaleCheck`, `rotationDeg`, `fill`, `keys` (overview /
  detail / unplaced / unaccounted) and `textOverlaps`; `tools/dev/run-app.mjs` prints and asserts scale, keys
  and overlaps.
- Check a job: `Key=... node tools/dev/run-app.mjs --job <file> --out .devcache/runs/x --port 81xx`, then
  `pdftoppm -png -r 100 report.pdf pg/p` and read the pages. The run fails if the three deliveries differ or the
  layout self-check (scale, key reconciliation) fails; `report-check.json` keeps the numbers.
- Fixtures: `node bench/reporttest.mjs` (illustrative example 1,714.73 sq ft; status rules; grayscale; blanks),
  `node bench/planfirsttest.mjs` (exact scale, the squaring turn, rotated-label overlap) and
  `node bench/sketch-quality-test.mjs` (the design check above).
- Acceptance jobs: `examples/residential-study.json` in the repo; customer examples stay in `bench/private/`.
