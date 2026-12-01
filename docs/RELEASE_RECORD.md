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

## Three estimate paths and the supplement path (2026-12-01)

- Spec: `docs/superpowers/specs/2026-12-01-three-paths-supplement-design.md`; plan: `docs/superpowers/plans/2026-12-01-three-paths-supplement.md`.
- The property panel starts with three paths: Roof report + cash quote (the existing cash builder), Insurance (Xactimate), Supplement.
- Supplement: the carrier's estimate PDF is read in the browser (`pdf-text.mjs` + `estimate-reader.js`, the price agent's reader); `supplement.js` finds what the carrier left out or short against the measured roof (S lines with reasons, carrier unit prices for short items, typed contractor prices remembered); `companycam.js` shows the CompanyCam photos with the owner's token; "Check photos with Claude" sends a text packet (no token, no photos) and Claude's JSON items come back into the panel; `xmBuildSupplementHTML` prints the company supplement layout with the reconciliation.
- Local parity (private PDFs, not committed): the browser reader reads 743 of 745 lines the same as pdftotext on 40 insurer estimates.
- Tests: `bench/estimate-reader-test.mjs`, `bench/supplement-rules-test.mjs`, `bench/companycam-test.mjs`, `tools/dev/carrier-pdf-test.mjs`, `tools/dev/supplement-doc-test.mjs`, `tools/dev/supplement-ui-test.mjs` (made-up carrier estimate, faked CompanyCam).
- **Next unfinished check:** the owner's cash quote format (path 1 still opens the existing cash builder); carrier name trimming when the heading line also carries a P.O. box.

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
- Sloped area against the measurement report on 117 roofs: median difference 4.5%, 90 within 10%, 12 more than 20% off (reference fixed in advance; 8 further properties with a report were refused). 12 of 179 properties were refused, 10 of them because Google's imagery shows no building outline.
- The large misses were each looked at: 4 are roofs hidden by trees, 3 are the wrong or a partial building where the address point is far from the building, 1 is a Google outline that joins two buildings, 3 have no established cause.
- These are differences from printed report quantities, not verified accuracy.
- **Next unfinished check:** warn before reporting when the address point is more than 20 m from the selected building or is not located to the rooftop (flags 4 roofs here, 3 of them large misses), then look for a usable signal for tree-hidden roofs. Owner: integration lead.

## Agents side: evaluation by category, case records, evidence auditor, change gate (2026-11-30)

The owner's four points for the model lab, after the independent review (`docs/CODEX_REVIEW.md`).
- **Evaluation by category** (`bench/eval/`, `bench/EVAL_BY_CATEGORY.md`). 180 real properties are frozen with tags taken from the references and rasters only (roof type, pitch band, tree cover, shadow, detached buildings, difficult edges, imagery year and quality), split into development (124) and holdout (56) by neighbourhood. Holdout answers sit in a separate private file that the bench tools and the lab's packet builder refuse; the scorer opens it only with an owner switch. Per-category scores carry Wilson and bootstrap intervals and a compare mode. Weakest categories on the development side: low pitch (median 14.6%), heavy tree cover and gable roofs (8.6%). Thin categories (low-slope, steep, separate detached measurements) are listed for collection.
- **Case records** (lab `organization/case-record.mjs`, viewer `tools/audit/`). One record per proposal: exact model and route, prompt template id and sha256 of the posted request, contract, run, source identity (never the image), region, proposal, reviewer disagreement, human correction, outcome (accepted only by a person), settled / reserved / unknown cost, owner and due date. Real-property cases publish seven fields only. The local viewer keeps image crops at most 14 days.
- **Evidence auditor** (`evidence-audit.js`, `.claude/skills/evidence-auditor/`, `docs/EVIDENCE_AUDIT_CONTRACT.md`). Claim-by-claim support check; unsupported claims make the report REVIEW REQUIRED and are ringed on the plan; it never blocks. On 104 development roofs flagged roofs were worse (median area 5.5% vs 4.0%, line 25% vs 17%); on the 13 blind roofs this was not confirmed.
- **Agent change gate** (`.github/workflows/agent-change-gate.yml`, `tools/dev/agent-change-gate.mjs`). Agent code only on `agent/case-*` branches; the lab refuses other writes in code (`organization/repo-writes.mjs`). The gate needs a regression test that fails on base and passes on head, the core suite, a reviewer of another family or a person, and the owner's approval of the latest commit. It is enforced only once the owner sets branch protection on main.
- **Tools.** promptfoo was tried with free models ($0) and not adopted (627 packages, an unavoidable call to its own server, nothing the lab does not already measure). Langfuse and OpenTelemetry were not adopted. Notes in `docs/APINEX_MODEL_FLEET.md` on the lab branch.
- **Lab pin.** Both lab workflows now run `fix/model-fleet-repair` at `0940169`. The no-model monitor ran on it locally: 12 reports, 0 trace failures, 12 PDFs, no model calls.
- **Report.** Merged with main: the 3D overview cover (brand colours) is sheet 1, the squared plan sheet 2.
- **Not verified:** the gate workflow on GitHub; case records from a real ledger (none retained); the evidence auditor on held-out roofs at a useful size.
- **Next unfinished check:** the owner sets branch protection (see the agents-side summary), then one agent change goes through the gate end to end. Owner: integration lead.

## Report sketch redesign, accessories verdict and two review findings (2026-11-29)

- **Sketch (owner's request).** The plan is squared to the sheet (north arrow turned with it, turn stated), the overview prints whole feet beside small gray keys with feet and inches kept in the takeoff, the outline is the heaviest line, and the 3D illustration takes the room the takeoff sheet has left. `bench/sketch-quality-test.mjs` is the standing design check. The sketch rules in `.claude/skills/roof-sketch-layout/SKILL.md` are updated to match.
- **Tracer.** Two fitted corners that land on one point no longer fold a facet (the audit used to discard that facet's fitted corners and leave a raster outline). Synthetic area MAPE 1.30 → 1.27% (seeds 1–120) and 1.28 → 1.26% (121–400); eave+rake and ridge+hip within 10% unchanged. Real reference, reference fixed in advance: median 4.51 → 4.50%, within 10% 90 → 90 of 117.
- **Tried and dropped.** Snapping outline runs within 6° of a wall direction: on the real roofs it moved within-3% from 39 to 37 and the median from 4.51 to 4.52%, and on its own it cost 0.02–0.03 points of synthetic area. About 39% of real outline length is still more than 3° off the wall directions; where the mask cuts a corner the height model is rounded too, so a real cut corner cannot be told from a missing one.
- **Accessories.** No accessory category can be counted reliably from the report-time rasters (`bench/ACCESSORIES_RESULTS.md`), so nothing was added to the report. The answer key from insurer estimates (60 whole-roof properties) and its reader are in `bench/reference/accessories_refs.py`.
- **Independent review (`docs/CODEX_REVIEW.md`).** RM-03 fixed: a cutout removes surface on its host's plane. RM-05 addressed: the reference test fixes its reference before scoring and counts refusals (`bench/EMAIL_REFERENCE_RESULTS.md`).
- **Not verified:** the Download step in the headless browser (it crashes there on the previous code too); preview and print carry identical bytes.
- **Next unfinished check:** reproduce RM-01 and RM-02 (the estimate pricing quantities the roof report withholds, and a stale estimate after settings or the property change), then fix them once the owner decides whether a draft estimate may leave the app. Owner: integration lead.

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
