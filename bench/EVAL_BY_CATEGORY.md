# Roof evaluation by category

A frozen, versioned roof test set and a scorer that reports accuracy **by kind of roof**, so a change can be seen
improving or worsening, say, low-pitch or tree-covered roofs rather than moving one overall pass rate. Addresses,
reference documents, answers and per-property scores stay in `bench/private/eval/` (git-ignored). This page holds
aggregates only.

These are differences from printed report quantities (Roofr, GAF, EagleView, adjuster sketches), not verified
accuracy: most references were read by script and have not been checked against the roof.

## The set

- Manifest `b02f008e735485fb` (sha256 of the canonical manifest), rules `eval-rules-v1`, holdout
  list `edaf5ced6ae05d8e` (sha256 of the salted, sorted holdout ids). Frozen 2026-11-30, before any
  scoring. `bench/eval/manifest-summary.json` holds every count below.
- 180 properties: the 179 email properties with a reference merged with the 43 regional ones (same slug, or the
  same Google building under two slugs, which happened once). 124 have a measurement report as the fixed reference,
  38 only an adjuster sketch, 18 only partial or ambiguous adjuster documents (kept for coverage, not scored).
- Every tag is stored with the rule and inputs that produced it. Inputs are reference documents and cached rasters
  only; the app's traced output is never read by the builder (`bench/eval/build-manifest.mjs`, rules in
  `bench/eval/rules.mjs`). Inputs read from a reference live with the answers, the manifest keeps their hash.

| Tag | Rule |
|---|---|
| roof type | low-slope: flat area >= 25% or pitch <= 2/12; complex: >= 15 facets; otherwise hip share of ridge+hip (gable < 0.15, hip > 0.6, else mixed), or, where the report prints no ridge/hip split, rake share of eave+rake (hip < 0.1, gable > 0.35) |
| pitch band | reference predominant pitch: low <= 4/12, mid, steep >= 8/12 |
| tree cover | tall canopy (> 2.5 m above ground, not building) in the 3 m ring beside the main building mask: clear < 16%, partial < 34%, heavy >= 34%. The 40 regional properties keep their frozen label; the rule reproduces it on all 40 |
| shadow | main-mask pixels darker than 0.45 x the mask median luminance: strong >= 10% |
| detached | the reference lists more than one structure, or the mask has a component of 150 sq ft to min(800 sq ft, half the main footprint) within 30 m |
| difficult edges | >= 15 facets, or mask footprint (sloped by the reference pitch) and reference main area differ by more than 20% |
| imagery | year band of the traced Google layer (2012-2016, 2017-2020, 2021+) and its quality (HIGH / MEDIUM) |

The brief asked for tree cover as the share of the mask *under* canopy. Measured that way it is near zero on every
roof (median 0.6%, max 10%): Google's building mask leaves the roof under a tree out of the outline, so the canopy
shows up beside it. The on-mask figure is kept in the private statistics as a diagnostic. The detached rule caps the
component size because without a cap a neighbour's house within 30 m tags nearly every subdivision lot; it still
counts a neighbour's shed, so `detached` is a loose tag (68 of 180).

## Split and what agents can see

- The regional assignment is kept: 25 dev, 3 regression, 15 blind. The rest are grouped by neighbourhood (same zip and
  within 700 m, chained); a group that holds a regional property takes its side, the others are assigned whole in a
  salted-hash order, sending a group to holdout while some category it touches is short of a 30% holdout share.
- Answers are in two files: `bench/private/eval/dev-answers.json` (dev + regression) and
  `bench/private/eval/holdout-answers.json` (blind + holdout).
- Lab contract: `organization/model-fleet.mjs` (`validateDevelopmentContext`) rejects any packet with `split: holdout` or
  `validation`. The mapping is dev, regression -> `development`; blind, holdout -> `holdout`. The lab's packet builder
  (`organization/case-work-packets.mjs`) admits only `split === 'development'` cases and reads only hash-checked files
  inside its own output folder (no `..`, no symlinks).
- Guard: `bench/eval/guard.mjs`. `bench/reference-run.mjs` and `bench/run.mjs` refuse the holdout file as `--list`
  (by name, real path, or content). The scorer opens `holdout-answers.json` only with `--holdout` and
  `ROOF_EVAL_HOLDOUT_OWNER=1`, never under CI, and appends each such read to `bench/private/eval/holdout-access.log`.
  `bench/eval/eval-test.mjs` checks the guard, that no committed bench / organization / server / workflow file names the
  holdout file outside the owner tools, and runs the lab's packet builder from the commit the lab workflows pin against a
  symlink to, and a path outside its folder to, a made-up holdout file.
- What the guard is not: a sandbox. Anyone with a shell on the owner's machine can open the file. The real separation is
  that `bench/private/` is never committed, so nothing in it reaches GitHub or the lab runners.

| Category | dev | regression | blind | holdout | total | reviewed |
|---|---|---|---|---|---|---|
| all | 121 | 3 | 15 | 41 | 180 | 65 |
| roofType: gable | 25 | 1 | 1 | 5 | 32 | 13 |
| roofType: unknown | 11 | 2 | 0 | 7 | 20 | 1 |
| roofType: complex | 34 | 0 | 7 | 7 | 48 | 27 |
| roofType: hip | 35 | 0 | 7 | 18 | 60 | 19 |
| roofType: mixed | 12 | 0 | 0 | 3 | 15 | 4 |
| roofType: low-slope | 4 | 0 | 0 | 1 | 5 | 1 |
| pitch: unknown | 32 | 2 | 0 | 23 | 57 | 10 |
| pitch: steep | 6 | 0 | 1 | 2 | 9 | 5 |
| pitch: mid | 63 | 0 | 14 | 14 | 91 | 43 |
| pitch: low | 20 | 1 | 0 | 2 | 23 | 7 |
| tree: heavy | 38 | 2 | 5 | 18 | 63 | 19 |
| tree: partial | 36 | 0 | 5 | 14 | 55 | 25 |
| tree: clear | 39 | 1 | 4 | 9 | 53 | 16 |
| tree: unknown | 8 | 0 | 1 | 0 | 9 | 5 |
| shadow: light | 96 | 1 | 11 | 35 | 143 | 49 |
| shadow: strong | 17 | 2 | 3 | 6 | 28 | 11 |
| shadow: unknown | 8 | 0 | 1 | 0 | 9 | 5 |
| detached: single | 72 | 1 | 10 | 29 | 112 | 43 |
| detached: detached | 49 | 2 | 5 | 12 | 68 | 22 |
| edges: unknown | 31 | 2 | 0 | 23 | 56 | 9 |
| edges: difficult | 45 | 1 | 7 | 9 | 62 | 31 |
| edges: normal | 45 | 0 | 8 | 9 | 62 | 25 |
| imageryYear: 2021+ | 45 | 2 | 5 | 16 | 68 | 20 |
| imageryYear: 2012-2016 | 54 | 1 | 10 | 19 | 84 | 34 |
| imageryYear: 2017-2020 | 22 | 0 | 0 | 6 | 28 | 11 |
| imageryQuality: HIGH | 96 | 3 | 15 | 33 | 147 | 53 |
| imageryQuality: MEDIUM | 25 | 0 | 0 | 8 | 33 | 12 |

"reviewed" counts cases whose fixed reference is `hand-transcribed` (48, the Drive transcriptions), `reader-read` (4)
or `script-read + spot-checked` (13); the other 97 are `script-read` and 18 have no scorable reference. 12 cases are
flagged because their references disagree (adjuster sketch vs report > 5%, or two reports > 3%): 11 on the development
side, 1 in holdout.

## Baseline: engine on `main` (bed4498), development side

Run with `bench/reference-run.mjs --jobs 3` from cached rasters only (no key set, so no network call was possible): all
180 trace processes finished; the app refused 5 development roofs that have a measurement report (no building outline
in the imagery). The main-building area is identical on all 178 properties that the earlier `fix/autotrace-accuracy` run
in `EMAIL_REFERENCE_RESULTS.md` also traced (`--compare` of the two runs: every category "within noise", change 0.0).

The holdout side (33 roofs with a measurement report) was **not** scored: it is the owner's to run once, with the
command below. Measurement-report reference; the adjuster-sketch reference (`--ref adjuster`) gives 5.3% median on 32
traced development roofs.

| Category | Split | Cases (reviewed) | Traced | Refused | Median abs | Bias (median signed) | Within 3% | Within 5% | Within 10% | Over 20% | Within 10% incl. refused |
|---|---|---|---|---|---|---|---|---|---|---|---|
| all | development | 91 (38) | 86 | 5 | 4.5% [3.8, 5.4] | +1.0% | 30/86 (35% [26, 45]) | 49/86 (57% [46, 67]) | 62/86 (72% [62, 80]) | 10/86 (12% [6, 20]) | 62/91 |
| roofType: complex | development | 34 (18) | 32 | 2 | 3.8% [2.2, 5.2] | +2.3% | 13/32 (41% [26, 58]) | 20/32 (62% [45, 77]) | 26/32 (81% [65, 91]) | 2/32 (6% [2, 20]) | 26/34 |
| roofType: gable | development | 22 (8) | 22 | 0 | 8.6% [4.5, 16.4] | -5.2% | 5/22 (23% [10, 43]) | 8/22 (36% [20, 57]) | 12/22 (55% [35, 73]) | 5/22 (23% [10, 43]) | 12/22 |
| roofType: hip | development | 18 (7) | 16 | 2 | 3.2% [1.1, 10.1] | +0.9% | 8/16 (50% [28, 72]) | 9/16 (56% [33, 77]) | 11/16 (69% [44, 86]) | 2/16 (12% [3, 36]) | 11/18 |
| roofType: low-slope | development | 4 (1) thin | 4 | 0 | 5.0% [2.7, 30.3] | -5.0% | 1/4 (25% [5, 70]) | 2/4 (50% [15, 85]) | 3/4 (75% [30, 95]) | 1/4 (25% [5, 70]) | 3/4 |
| roofType: mixed | development | 12 (3) | 12 | 0 | 4.1% [2.3, 4.7] | +4.1% | 3/12 (25% [9, 53]) | 10/12 (83% [55, 95]) | 10/12 (83% [55, 95]) | 0/12 (0% [0, 24]) | 10/12 |
| roofType: unknown | development | 1 (1) thin | 0 | 1 | - | - | - | - | - | - | - |
| pitch: low | development | 21 (7) | 20 | 1 | 14.6% [4.6, 24.6] | -5.0% | 3/20 (15% [5, 36]) | 7/20 (35% [18, 57]) | 9/20 (45% [26, 66]) | 7/20 (35% [18, 57]) | 9/21 |
| pitch: mid | development | 63 (26) | 60 | 3 | 4.1% [2.7, 5.0] | +1.6% | 24/60 (40% [29, 53]) | 37/60 (62% [49, 73]) | 48/60 (80% [68, 88]) | 3/60 (5% [2, 14]) | 48/63 |
| pitch: steep | development | 6 (4) thin | 6 | 0 | 3.1% [1.4, 8.2] | +3.1% | 3/6 (50% [19, 81]) | 5/6 (83% [44, 97]) | 5/6 (83% [44, 97]) | 0/6 (0% [0, 39]) | 5/6 |
| pitch: unknown | development | 1 (1) thin | 0 | 1 | - | - | - | - | - | - | - |
| tree: clear | development | 32 (11) | 31 | 1 | 4.6% [2.6, 5.5] | +3.9% | 11/31 (35% [21, 53]) | 17/31 (55% [38, 71]) | 25/31 (81% [64, 91]) | 2/31 (6% [2, 21]) | 25/32 |
| tree: heavy | development | 30 (10) | 30 | 0 | 8.6% [4.0, 15.3] | -3.9% | 5/30 (17% [7, 34]) | 13/30 (43% [27, 61]) | 16/30 (53% [36, 70]) | 7/30 (23% [12, 41]) | 16/30 |
| tree: partial | development | 25 (14) | 25 | 0 | 2.7% [1.3, 4.7] | +0.9% | 14/25 (56% [37, 73]) | 19/25 (76% [57, 89]) | 21/25 (84% [65, 94]) | 1/25 (4% [1, 20]) | 21/25 |
| tree: unknown | development | 4 (3) thin | 0 | 4 | - | - | - | - | - | - | - |
| shadow: light | development | 71 (30) | 71 | 0 | 4.0% [3.6, 4.7] | +1.5% | 27/71 (38% [28, 50]) | 45/71 (63% [52, 74]) | 53/71 (75% [63, 83]) | 9/71 (13% [7, 22]) | 53/71 |
| shadow: strong | development | 16 (5) | 15 | 1 | 5.9% [5.2, 12.0] | -1.7% | 3/15 (20% [7, 45]) | 4/15 (27% [11, 52]) | 9/15 (60% [36, 80]) | 1/15 (7% [1, 30]) | 9/16 |
| shadow: unknown | development | 4 (3) thin | 0 | 4 | - | - | - | - | - | - | - |
| detached: detached | development | 43 (14) | 43 | 0 | 4.6% [3.8, 5.9] | -0.1% | 15/43 (35% [22, 50]) | 25/43 (58% [43, 72]) | 31/43 (72% [57, 83]) | 8/43 (19% [10, 33]) | 31/43 |
| detached: single | development | 48 (24) | 43 | 5 | 4.5% [3.6, 5.7] | +2.4% | 15/43 (35% [22, 50]) | 24/43 (56% [41, 70]) | 31/43 (72% [57, 83]) | 2/43 (5% [1, 15]) | 31/48 |
| edges: difficult | development | 46 (22) | 44 | 2 | 5.1% [3.8, 10.4] | +1.8% | 13/44 (30% [18, 44]) | 21/44 (48% [34, 62]) | 28/44 (64% [49, 76]) | 9/44 (20% [11, 35]) | 28/46 |
| edges: normal | development | 45 (16) | 42 | 3 | 4.0% [2.6, 4.7] | +0.7% | 17/42 (40% [27, 56]) | 28/42 (67% [52, 79]) | 34/42 (81% [67, 90]) | 1/42 (2% [0, 12]) | 34/45 |
| imageryYear: 2012-2016 | development | 39 (19) | 34 | 5 | 4.7% [3.1, 5.7] | +1.1% | 12/34 (35% [21, 52]) | 20/34 (59% [42, 74]) | 26/34 (76% [60, 88]) | 3/34 (9% [3, 23]) | 26/39 |
| imageryYear: 2017-2020 | development | 16 (8) | 16 | 0 | 3.9% [1.5, 10.1] | +0.5% | 7/16 (44% [23, 67]) | 9/16 (56% [33, 77]) | 11/16 (69% [44, 86]) | 2/16 (12% [3, 36]) | 11/16 |
| imageryYear: 2021+ | development | 36 (11) | 36 | 0 | 4.5% [3.6, 7.4] | +2.1% | 11/36 (31% [18, 47]) | 20/36 (56% [40, 70]) | 25/36 (69% [53, 82]) | 5/36 (14% [6, 29]) | 25/36 |
| imageryQuality: HIGH | development | 73 (29) | 68 | 5 | 4.7% [4.0, 5.6] | +0.8% | 19/68 (28% [19, 40]) | 38/68 (56% [44, 67]) | 48/68 (71% [59, 80]) | 9/68 (13% [7, 23]) | 48/73 |
| imageryQuality: MEDIUM | development | 18 (9) | 18 | 0 | 2.6% [1.2, 6.4] | +1.6% | 11/18 (61% [39, 80]) | 11/18 (61% [39, 80]) | 14/18 (78% [55, 91]) | 1/18 (6% [1, 26]) | 14/18 |

Pitch and lines (traced roofs where the reference prints the value; feet, median absolute error, n in brackets):

| Category | Split | Pitch /12 (exact) | Eave ft | Rake ft | Ridge+hip ft | Valley ft |
|---|---|---|---|---|---|---|
| all | development | 0.0 (62/86) | 37 (86) | 22 (85) | 31 (66) | 16 (84) |
| roofType: complex | development | 0.0 (27/32) | 54 (32) | 34 (31) | 61 (25) | 31 (32) |
| roofType: gable | development | 0.0 (14/22) | 28 (22) | 28 (22) | 22 (15) | 11 (21) |
| roofType: hip | development | 0.0 (10/16) | 24 (16) | 20 (16) | 11 (15) | 5 (16) |
| roofType: low-slope | development | 0.5 (2/4) | 79 (4) | 17 (4) | 12 (2) | 5 (3) |
| roofType: mixed | development | 0.0 (9/12) | 25 (12) | 13 (12) | 25 (9) | 12 (12) |
| pitch: low | development | 0.0 (13/20) | 36 (20) | 31 (20) | 25 (15) | 8 (18) |
| pitch: mid | development | 0.0 (45/60) | 36 (60) | 20 (59) | 33 (45) | 17 (60) |
| pitch: steep | development | 0.0 (4/6) | 62 (6) | 28 (6) | 8 (6) | 36 (6) |
| tree: clear | development | 0.0 (23/31) | 37 (31) | 31 (31) | 31 (25) | 17 (31) |
| tree: heavy | development | 0.0 (22/30) | 34 (30) | 25 (30) | 42 (19) | 17 (28) |
| tree: partial | development | 0.0 (17/25) | 35 (25) | 14 (24) | 12 (22) | 13 (25) |
| shadow: light | development | 0.0 (51/71) | 37 (71) | 21 (70) | 31 (55) | 16 (69) |
| shadow: strong | development | 0.0 (11/15) | 29 (15) | 34 (15) | 31 (11) | 17 (15) |
| detached: detached | development | 0.0 (29/43) | 30 (43) | 25 (42) | 29 (34) | 11 (41) |
| detached: single | development | 0.0 (33/43) | 37 (43) | 21 (43) | 34 (32) | 19 (43) |
| edges: difficult | development | 0.0 (34/44) | 43 (44) | 34 (43) | 57 (32) | 29 (42) |
| edges: normal | development | 0.0 (28/42) | 22 (42) | 16 (42) | 16 (34) | 8 (42) |
| imageryYear: 2012-2016 | development | 0.0 (30/34) | 26 (34) | 21 (34) | 33 (28) | 19 (34) |
| imageryYear: 2017-2020 | development | 0.0 (9/16) | 30 (16) | 16 (15) | 33 (14) | 14 (15) |
| imageryYear: 2021+ | development | 0.0 (23/36) | 38 (36) | 27 (36) | 27 (24) | 11 (35) |
| imageryQuality: HIGH | development | 0.0 (54/68) | 37 (68) | 22 (68) | 31 (56) | 16 (67) |
| imageryQuality: MEDIUM | development | 1.0 (8/18) | 29 (18) | 22 (17) | 27 (10) | 15 (17) |

## Too thin to judge, and what to collect

Fewer than 10 cases with a measurement reference (development / holdout):

- **Low-slope and flat-section roofs: 4 / 1.** Collect at least 15, especially with a separate flat area on the report.
- **Steep roofs (>= 8/12): 6 / 3**, of which steep complex roofs with heavy canopy: 4 in total. Collect 10 or more steep
  roofs, half of them complex.
- **Low-pitch roofs (<= 4/12): 21 / 2.** The worst category on the baseline (median 14.6%, 7 of 20 over 20%) and almost
  absent from holdout: collect 10 or more low-pitch roofs for holdout.
- **Holdout gable 3, mixed 2, clear 7, 2017-2020 imagery 3, MEDIUM-quality imagery 5, strong shadow 5.** Each needs about
  10 more before a holdout change in that category means anything.
- **Detached buildings in the reference: 8** development reports list several structures. Collect reports that measure a
  detached garage or shop separately, so `detached` can be tightened to reference-backed cases.
- **Review status:** 53 of 91 development references and 15 of 33 holdout references are script-read only. Hand-check
  the holdout ones first.

Wide intervals elsewhere (gable 4.5 to 16.4%, heavy canopy 4.0 to 15.3%) mean a change has to move a category by
several points before `--compare` calls it beyond noise.

## Synthetic categories

`node bench/report.mjs --by-category results/x.jsonl` adds a per-category table to the synthetic benchmark (output
without the flag is unchanged). Engine on `main`, 600 seeds (`bench/run.mjs --n 600 --seed 1`), 352 houses scored:

| Category | Houses | Area MAPE | Within 3% | Facets exact | Pitch ok | Ridge+hip within 10% | Report-grade |
|---|---|---|---|---|---|---|---|
| plain | 32 | 0.30% | 100% | 100% | 100% | 100% | 88% |
| tree (over the roof) | 71 | 2.03% | 82% | 23% | 94% | 39% | 3% |
| canopy (cuts the mask) | 73 | 2.13% | 80% | 30% | 96% | 44% | 6% |
| multi-level | 174 | 1.43% | 88% | 14% | 95% | 48% | 2% |
| multi-wing | 287 | 1.42% | 88% | 26% | 95% | 57% | 11% |
| detached | 0 | - | - | - | - | - | - |
| hard rendering | 145 | 1.79% | 83% | 31% | 89% | 50% | 15% |

A house can be in several categories. `synth.mjs` does not generate detached buildings, so that row stays empty
until it does.

## Commands

```sh
# freeze (once; refuses to overwrite without --refreeze, which makes a new manifest hash)
node bench/eval/build-manifest.mjs stats && node bench/eval/build-manifest.mjs freeze
# run an engine on the set (cached rasters only when no key is set)
node bench/reference-run.mjs --list bench/private/eval/run-list.json --out bench/private/eval/runs/<label> --jobs 3
# score the development side, or compare two runs
python3 -I bench/eval/score_by_category.py bench/private/eval/runs/<label> [--ref adjuster] [--md out.md]
python3 -I bench/eval/score_by_category.py --compare bench/private/eval/runs/<A> bench/private/eval/runs/<B>
# owner only: include the holdout (logged)
ROOF_EVAL_HOLDOUT_OWNER=1 python3 -I bench/eval/score_by_category.py bench/private/eval/runs/<label> --holdout
# tests (made-up data; also in .github/workflows/tests.yml)
node bench/eval/eval-test.mjs && python3 -I bench/eval/score_by_category_test.py
```
