# Release record (standing brief)

Read this first in every work cycle: resume at **Next unfinished check**.

## Active milestone: B. Simplify and professionalize the report

**Milestone B step 1 done:** `docs/OUTPUT_INVENTORY.md`.

**Milestone B step 2 (2026-11-27):** both inventory findings are fixed, and an independent review was applied to the fixes.
- Estimate pages are now searchable.
- One business name (Diversity Contracting) is used throughout.
- `tools/dev/estimate-text-test.mjs` checks the estimate-only PDF and the Report + estimate PDF. Every page must render identically with and without the text layer, and the searchable words must sit on the printed ink. It also covers accented names, the replaced old default, and a name the user typed, which must be kept.
- The test fails on each defect the review found, and on a layer shifted by 0.06 in.

**Next unfinished check:** verify the commercial, leads and permits outputs. Open owner question: should the cash-estimate builder (`cash/`) also say Diversity Contracting? Owner: integration lead.

## Agent operations: model fleet repair (2026-11-28)

- The laboratory's paid models were failing for three reasons:
  - paid calls were cut at 45 s;
  - each cut call kept a phantom charge that used up the $3 daily cap;
  - one timeout blocked a paid model permanently.
- The repair is on `fix/model-fleet-repair` (5a58702, on top of 898618b). It streams only the paid routes verified to report cost, and lets the block expire after a day while the hold stays charged. Details and evidence: `docs/APINEX_FLEET_REPAIR.md` on that branch.
- Measured on isolated ledger copies with the real caps: valid contributions 18 → 39 of 51, independently reviewed 38, committed $1.18 (was $2.98–$4.71), real spend $0.42.
- Deploy: this PR moves the pins in `roof-cloud.yml` and `roof-monitor.yml` together; `tools/dev/continuous-workflows-test.py` requires the two to match. The monitor makes no model calls, and its no-model cycle at 5a58702 was checked locally: 3 cases, 3 PDFs read back, 0 failures.
- **Next unfinished check:** after merge, one manual `cycle` after about 04:15 UTC (once the 11-28 holds age out) to refresh the published full-roster journal. Owner: integration lead.

## Agent operations: second fleet fix and portal corrections (2026-11-29)

- Both workflows pin `24e9cb1` (`fix/model-fleet-repair`). It adds two things to the repaired fleet:
  - non-streamed paid calls get 70 s (was 45 s);
  - a malformed answer whose cost is known gets one corrected retry.
- Measured on an isolated ledger with the real caps: 40 of 51 models valid (was 39), 38 independently reviewed, $0.74 committed (was $1.18), 9 unknown-cost calls (was 12).
- Which models fail varies from run to run. The remaining failures are answers malformed twice in a row, provider stream errors and two slow routes.
- The company map was corrected after an independent review found it showed more movement than the journals record. It now replays only completed reviews, and its numbers follow the page's own rules.
- Done: two manual `cycle` runs on 11-29 (see the next section).

## Agent operations: gateway errors and held charges (2026-11-29)

- Two paid full-roster runs were made on 11-29 with the owner's approval. Results from the published journals and the provider wallet:
  - run 46216623569: 33 of 51 valid, real spend $0.03;
  - run 46224058489: 31 of 51 valid, real spend $0.0143.
- Why the paid side fell short: the provider gateway answered HTTP 502 within seconds for several paid text models and for every image model. Each such failure kept its whole reservation in the ledger ($2.21 held against $0.03 spent in the first run) and blocked that model for a day. The held amount filled the $3 day cap, so later paid models were refused without being called.
- Both workflows now pin `0d0966c` (`fix/model-fleet-repair`). It adds:
  - one retry after a fast gateway rejection (502/503/504 within 15 s with no usage in the body), honouring Retry-After up to 65 s, as a new task with its own full reservation;
  - wallet reconciliation: a paid run records the provider wallet before its first paid call and may lower the holds of its own unknown-cost attempts when the wallet shows the money was not spent. Holds are only lowered, never raised; earlier runs' holds are never touched; every lowering leaves an audit event.
- Checks: 416 `organization/*.test.mjs` tests pass. An independent review replayed the first run's ledger: holds $2.211037 become $0.013563 and the five refused models pass the budget check. The no-model monitor profile was run on the new commit (12 reports, 0 failures).
- Known limit, stated by the review: if the provider posts a charge later than the code assumes (120 s after a fast gateway rejection, 600 s otherwise), a lowered hold can sit below real spend; the code then detects the gap and stops lowering, but does not add it back. Paid runs are started by hand only (scheduled runs call free models and spend nothing), and each is watched against the wallet from outside. Not yet measured: how quickly the provider posts a charge, and whether the workflow key's own spend figure moves (if it does not, reconciliation refuses and only the retry helps).
- The 11-29 holds and the one-day blocks on six paid models are not released by this change. They expire by about 04:35 UTC on 11-30.
- **Next unfinished check:** one manual `cycle` after 04:35 UTC on 11-30, watched against the wallet; read its `walletReconciliation` summary and the published journal. Owner: integration lead.

## Sketch design: plan squared to the sheet, straighter outline, design check (2026-11-29)

The owner pulled a report and said the sketches looked terrible: the plan stood at 45 degrees on the sheet, the outline was crooked, the plan was crowded with keys and feet-inch labels, and the 3D picture was tiny.

**Drawing (`roofpdf.js`; no measurement changes):**
- A traced roof is drawn squared to the sheet. The turn is the building's dominant wall direction (length-weighted median of the outline pieces near the busiest direction), the north arrow turns with the plan and still points to true north, the footnote states the turn, and the aerial inset and detail sheets turn the same way. Sketches from a source document keep their own orientation.
- Overview labels give each length to the nearest foot beside a small gray key; the takeoff keeps feet and inches and the sheet says so. Callouts are a key on a hairline. The outline is the heaviest line. When more than a third of the keys find no room beside their line, the overview keeps lengths only and every key moves to the detail sheets.
- The 3D illustration takes the room the takeoff sheet has left (never an extra sheet), is seen square to the building, lit from one side, with a contact shadow.
- Rules updated in `.claude/skills/roof-sketch-layout/SKILL.md`.

**Tracer (`autotrace2.js`; these change measurements):**
1. Corner fold. A hip that reaches the outline a few pixels short of its corner left a short chain whose two fitted ends could swap order; the facet folded by millimetres, the audit read a crossing and threw away every fitted corner of the facet. Such a chain now has no length.
2. Small-angle rule (`axisSupported`). An outline run whose own direction is within 6 degrees of one of the building's two wall directions takes that direction when every point lies within 0.3 m of the wall-direction line (0.6 m in the corner zone at each end), the run is straight in itself (0.08 m RMS) and it does not touch tree canopy. The turn is about the run's centroid. Applied to the outline runs only; the footprint raster is unchanged.

**Where the crookedness comes from (finding).** On 167 traced real roofs, 42% of outline length ran more than 3 degrees off the building's two wall directions: 19 points within 3-12 degrees, 13 within 12-30, 10 beyond 30. The 3-12 band is mostly straight walls read through a building mask that is good to two or three pixels: a run was put on the wall direction only when every pixel lay within 0.2 m and, for clean runs, when the fit was nearly as good as the free fit, so a 3 m wall leaning 4 degrees (0.23 m end to end) kept its lean. The other two bands are corners the mask or the height model cuts off (pool cages, canopy, blur): squaring those needs evidence the data does not hold, and fixture D15 forbids it.

| Gate | Before | Corner fold only | Both (shipped) |
|---|---|---|---|
| Engine tests (34) | 34 pass | 34 pass | 34 pass |
| Synthetic seeds 1-120: area MAPE / eave+rake within 10% / ridge+hip within 10% | 1.30% / 76.1% / 66.2% | 1.27% / 76.1% / 66.2% | 1.30% / 76.1% / 67.6% |
| Synthetic seeds 121-400: same | 1.28% / 82.1% / 60.5% | 1.26% / 82.1% / 60.5% | 1.28% / 82.7% / 60.5% |
| Real reference (117 roofs): median / within 10% / over 20% | 4.4% / 91 / 11 | 4.4% / 91 / 11 | 3.99% / 92 / 11 |
| Real reference: within 3% / within 5% / mean | 41 / 70 / 8.0% | 41 / 71 / 7.99% | 39 / 70 / 8.03% |
| Real outline more than 3 degrees off the wall directions (167 roofs, mean share) | 42.3% | 42.1% | 39.3% |

Read the table plainly: the small-angle rule by itself costs 0.02-0.03 points of synthetic area MAPE (a wall with a 0.3 m bump-out can read as a lean and be squared); the corner-fold fix gains the same amount, so the two together sit exactly on the old figures. On real roofs the rule moves the median from 4.4% to 3.99% and one more roof inside 10%, and two roofs out of the within-3% group. The two changes are separate commits so the rule can be reverted on its own.

**Tried and dropped (each measured):**
- The same rule on the footprint raster as well: more of the real outline squared (36% off-axis instead of 39%), but synthetic area MAPE 1.31% / 1.30% (worse than before), and on its own eave+rake within 10% fell on seeds 121-400 (82.1% to 81.5%).
- Reading the wall directions from the long outline runs instead of the roof planes: the direction was more accurate (17.22 against a true 17.19; the planes gave 17.12) but it changed which pixels the regularised footprint kept, hips ended 2 ft short of their corners on the 3/12 hip fixture (`ridge-hip-test` failed) and ridge+hip within 10% fell to 63.4%.
- Trying the wall direction before a facet's own contour direction: one synthetic house lost 3% of area; area MAPE 1.33-1.35%.
- Squaring cut corners: not attempted in code. Fixture D15 requires a real 1.7 m corner cut to stay diagonal, and where the mask cuts a real corner the height model is rounded too, so there is no evidence to tell the two apart.

**Standing check:** `bench/sketch-quality-test.mjs` (in CI): on 12 fixed synthetic houses the plan is squared within 1 degree (0.70 worst), off-axis outline share mean 6.4% / worst 19.7% (limits 9% / 26%), 34 outline pieces under 3 ft (limit 45), no text overlaps, drawing at least 60% of its window (75% worst); a mask that leans 2.5 degrees over 10 m is drawn 0.4 degrees off the wall direction (1.6 before), and a wall really 12 degrees off keeps its angle. Synthetic masks are cleaner than real ones, so the outline figures guard against regression; they do not predict how square a real roof comes out.

**Still not good:** on real roofs about 39% of outline length is still more than 3 degrees off the wall directions. Cut corners, canopy edges and medium-quality flights draw as they are measured: short diagonals where a square corner probably is, and wandering edges on blurred roofs. The report says "review required" on those and the drawing does not hide them.

**Not verified here:** the Download button in the headless browser (the page crashes at the download step on the old code too); Preview and Print were exercised and the PDF bytes were built with the app's own builder.

## Tracer and export check: five engine fixes (2026-11-29)

Found by the subscription review lab, each reproduced by an independent check and gated on the synthetic benchmark before it was kept. These are synthetic-benchmark figures, not field accuracy.

- **Level ridge reported as hip** (`autotrace2.js`): the ridge/hip limit was a fixed rise of 0.07, so a few degrees of azimuth error on a steep roof typed a level ridge as a hip. The limit now scales with the shallower plane's pitch (0.3 × pitch, never under 0.07). Check: `bench/ridge-hip-test.mjs`.
- **Flat-topped object on a ridge, hip or valley kept as a facet** (band absorption): it is absorbed when it stands above every plane around it. Narrow reach: only objects almost on the crease. Check: `bench/crease-object-test.mjs`.
- **Blurred drop-off along a long eave kept as a steep facet**: the size cap no longer protects a strip narrower than the band limit. Only eaves of about 44 m or more under heavy blur. Check: `bench/steep-drop-test.mjs`.
- **Hidden zone left pointing at an absorbed region**: a zone now follows the facet that took over most of its pixels, so it names a live facet and quotes that facet's pitch. Check: `bench/hidden-zone-test.mjs`.
- **Plane-conflict export check missed corners on either side of a grid line** (`roofmodel.js`): shared corners are now matched by distance. Check: three cases in `bench/modeltest.mjs`.

Each new check fails on the previous engine.

| Benchmark (`bench/run.mjs`, before → after) | Seeds 1–120, 71 houses | Seeds 121–400, 162 houses | Seeds 401–1200, 474 houses |
|---|---|---|---|
| Area MAPE | 1.30 → 1.30% | 1.28 → 1.28% | 1.30 → 1.30% |
| Ridge+hip within 10% | 66.2 → 66.2% | 60.5 → 60.5% | 59.9 → 59.7% |
| Eave+rake within 10% | 73.2 → 76.1% | 81.5 → 82.1% | 79.1 → 79.3% |
| Ridge within 10% | 53.7 → 53.7% | 62.0 → 67.7% | 60.0 → 66.2% |
| Hip within 10% | 52.5 → 52.5% | 50.0 → 50.0% | 51.7 → 50.6% |
| Eave within 10% | 88.7 → 85.9% | 80.9 → 80.9% | 81.0 → 80.6% |
| Rake within 10% | 27.9 → 27.9% | 37.6 → 40.4% | 45.6 → 46.2% |
| Report-grade houses | 22.5 → 21.1% | 15.4 → 16.0% | 19.2 → 19.6% |

- **What got worse, and why:** with false hips gone, hips and eaves that were already under-measured lose the false length that was padding them. On seeds 1–120 two houses leave eave within-10% and one leaves report-grade; on seeds 401–1200 ridge+hip loses one house and hip within-10% falls 1.1 points.
- **Hidden zones (seeds 401–1200):** zones with no facet 10 → 0; mean zone-pitch error 1.5 → 0.6 /12. One zone got worse (8/12 → 14/12 on a true 8/12 roof) because the facet that took it over is itself mis-fitted.
- **Tried and not kept:** stale adjacency in bump absorption (no effect through the full trace on 707 houses); a 0.7 m canopy-walk step (mixed result); testing the pixel stepped to in the canopy walk (no headline change).
- **Not done:** no real-house comparison for these five changes. The same fixed ridge limit remains in `classifyInternal` (about 13 ft across 233 houses). Small mis-fitted facets still type some eaves as rakes.

## Reference test against emailed reports (2026-11-29)

- 179 properties with a Roofr, GAF, EagleView or adjuster reference were pulled from company email and the earlier Drive set, and each address was traced with this branch's engine. Aggregate: `bench/EMAIL_REFERENCE_RESULTS.md`. Property table: private.
- Sloped area against the measurement report on 117 roofs: median difference 4.4%, 91 within 10%, 11 more than 20% off. 12 of 179 properties were refused, 10 of them because Google's imagery shows no building outline.
- The 11 large misses were each looked at: 4 are roofs hidden by trees, 3 are the wrong or a partial building where the address point is far from the building, 1 is a Google outline that joins two buildings, 3 have no established cause.
- These are differences from printed report quantities, not verified accuracy.
- **Next unfinished check:** warn before reporting when the address point is more than 20 m from the selected building or is not located to the rooftop (flags 4 roofs here, 3 of them large misses), then look for a usable signal for tree-hidden roofs. Owner: integration lead.

## Milestone A. Uneven roof edges (closed)

**Last verified result (2026-11-27):**
- Shallow kinks in straight eave and rake runs are fixed in the tracer (PR #11, merged).
- The entry zig-zag is fixed. Two small blurred drop-off regions fitted at about 22/12 had been keeping each other as "roof planes at that pitch", so both survived as facets with a ring of short rake, step and wall lines. Regions steeper than 20/12 no longer vouch for each other (`autotrace2.js`, band absorption).
- Regression checks: `bench/straight-edge-test.mjs` and `bench/steep-drop-test.mjs`, both of which fail on the previous engine.

**Second real roof (2026-11-27):** the earlier odd-plane property, traced fresh through the app. Shallow kinks 9 (before #11) → 4. Sloped area 4,256.8 → 4,260.9 ft² (+0.1%), reconcile 122/122.
- The four remaining turns are not clean straight-eave cases. One is at a chimney on the north-west corner; three are where tree canopy covers the eave on the east and south-east. They stay unstraightened because the edge isn't visible there; snapping them would guess geometry.
- The real irregularities survive: the stepped south side around the entry walk and the south-east gable bump.
- The steep drop-off fix does not change this roof (no regions above 20/12).

**Milestone A status:** closing evidence is complete (failing case, regression checks, before/after including downloaded reports, root cause, measurement deltas, second roof).

**Milestone A: closed** (PRs #11 and #12 merged, live).

Entry fix, reproduction property: facets 38 → 36, lines 185 → 174. Sloped area 5,588.90 → 5,483.29 ft² (−1.9%) because the steep pixels are no longer counted at 22/12. Plan area 4,720.3 → 4,722.4 ft². Rakes −50.3 ft, step flashing −28.6 ft, wall flashing −5.6 ft, hips −1.7 ft, valleys −2.9 ft. Synthetic benchmark: area MAPE 1.35% → 1.30%; ridge+hip within 10% unchanged at 66.2%; eave+rake within 10% 74.6% → 73.2% (one house).

### Evidence

| Item | Where | Result |
|---|---|---|
| Reproduction | Supplied reproduction property (address withheld from this public file), address flow through the app; page 1 at 110 dpi, US Letter | Straight eave runs bent 3–25° at junctions; 40 outline/step lines under 3 ft |
| Pipeline trace | engine raw output = stored roof = PDF input (38 facets, 185 lines in each) | The deviation starts in the tracer, not in storage, transforms or rendering |
| Root cause | `reconstruct()` fits every outline piece to its own pixels. At a hip foot, a T junction with a height break, or a blur-rounded corner, neighbouring pieces of one straight eave get slightly different lines, and the outline kinks where they meet | Confirmed by instrumentation on synthetic houses |
| Metric | `bench/wobble-run.mjs` (shallow 3–25° turns between outline pieces) | Synthetic (truth 0): 94 kinks / 41 houses → 33 / 26. Real property: 12 → 8 |
| Controls | Straight: houses 12, 13, 47, 58 (`straight-edge-test`). Intentional jog: D13, a 0.6 m eave offset, survives. Real diagonals: D15 corner cuts survive | Pass |
| Arithmetic | `examples/gable-control.json` through the app and `bench/gable-control-test.mjs` | 600.00 ft² projected, 670.82 ft² sloped, ridge 30.00 ft, reconcile 50/50 |
| Measurement delta (this is a geometry fix, not display-only) | Real property | Sloped 5,570.92 → 5,588.90 ft² (+0.32%). Eaves +5.7 ft, rakes −2.0 ft, steps +2.1 ft, valleys +0.9 ft, hips −0.5 ft; ridge and walls unchanged |
| Synthetic benchmark (120 seeds, 71 houses) | `bench/run.mjs` | Area MAPE 1.29% → 1.35%; ridge+hip within 10% 67.6% → 66.2%; eave+rake within 10% 73.2% → 74.6% |

Known and recorded: D15's short corner cut is traced at about 37° (true 45°); this predates the fix. The test now checks that it stays a diagonal and reports the angle. One synthetic house (56) went from 1 to 2 kinks.

## Backlog (not the active milestone)

- Milestone B (remaining): report design department and competitor research, two report candidates, reader-task timing with real readers.
- Milestone C: fresh-user journey, scorecard, cost per report, disputed-measurement trace, sales sample, release verdict.
- Agent operations: catalogue all accessible models with a capability trial each, a durable queue with claim expiry and idempotent results, a 1,000-assignment simulation, and a persistent scheduler. The scheduler needs an authorized persistent host or CI schedule plus a spending authorization.
- Ridge/hip accuracy trade-off in the handoff tracer; step-flashing overestimate (ratio about 1.9).
