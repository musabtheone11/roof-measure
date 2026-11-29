# Reference test: the app against measurement reports and adjuster estimates from company email

Run 2026-11-29 on branch `fix/autotrace-accuracy` (engine with the five tracer fixes). Addresses, documents and the property table are private (`bench/private/email/`, git-ignored). These are differences from printed report quantities, not verified accuracy: the reports were not independently checked against the roofs, and source dates differ.

## What was collected

- Mailbox search by month for measurement reports and for adjuster, insurer and claim estimates: 1,040 threads, 814 PDFs kept, 142 exact duplicates.
- A script read the Roofr, GAF QuickMeasure, EagleView and Xactimate-layout PDFs. 107 scans and unusual layouts were read by reviewers from the page images.
- An independent spot-check of 35 scripted readings found every Roofr (8) and GAF (6) value correct and three faults that were then fixed and re-checked: shingle lines with "felt" on the same line were dropped, EagleView hips took the combined ridge+hip figure, and an insurer's sample-guide page was read as data.
- 179 properties have a usable reference: 125 with a measurement report, 103 with an adjuster or insurer estimate, 45 with both. This includes the 48 properties collected earlier from the shared Drive.
- The contractor's own estimates and the app's own reports are excluded as references.

## How it was run

- Each address was geocoded and traced from Google Solar data with `bench/reference-run.mjs`. The list given to the tracer holds addresses only.
- The app's figure is the main building's sloped area. The total over every building it traced on the lot is shown as a second row.
- Adjuster estimates are scored only when the document's roof total is consistent and the removal squares match it ("whole roof"). Partial repairs and documents whose own totals disagree are not scored.
- The engine live on `main` and this branch give the same area on every roof: the five fixes change line types, not area.

## Result: sloped roof area

167 of 179 properties were traced. 12 were refused by the app: 10 because Google's imagery (2012 to 2019) shows no building outline at the address, 2 because the building mask did not support the selected roof.

| Compared with | Roofs | Median difference | Within 3% | Within 5% | Within 10% | Over 20% | Median signed |
|---|---|---|---|---|---|---|---|
| Measurement report, main building | 117 | 4.5% | 39 | 68 | 90 | 12 | +1.5% |
| Measurement report total, every building traced on the lot | 117 | 4.7% | 34 | 61 | 80 | 16 | +1.9% |
| Roofr | 69 | 4.7% | 21 | 37 | 51 | 8 | +1.5% |
| GAF QuickMeasure | 46 | 4.0% | 16 | 29 | 37 | 4 | +1.6% |
| EagleView | 4 | 6.2% | 2 | 2 | 2 | 1 | -0.8% |
| Adjuster estimate, whole-roof scope | 44 | 5.4% | 11 | 19 | 25 | 8 | +0.2% |
| Adjuster sketch, no removal line read | 24 | 6.0% | 7 | 9 | 20 | 2 | +1.9% |
| For scale: adjuster sketch against measurement report, same roof | 35 | 2.0% | 20 | 26 | 29 | 3 | +0.9% |

**How the reference is fixed.** The reference for each property is set before the app's figure is looked at: the first report on file, and, where that report lists several structures (10 do), its largest structure against the app's main building and its total against every building the app traced. An earlier version of this page kept the nearer of those figures and the nearest of several reports, which an independent review rightly called a choice made after seeing the answer; that version read 4.4% median and 91 within 10%.

**Counting refusals.** 125 properties have a measurement report. The app refused 8 of them, so 90 of 125 (72%) came out within 10%, not 90 of 117.

In squares against the measurement report: median difference 1.4 SQ; 44 of 117 within 1 SQ, 76 within 2 SQ, 17 more than 5 SQ off.

### By Google imagery

| Compared with | Roofs | Median difference | Within 3% | Within 5% | Within 10% | Over 20% | Median signed |
|---|---|---|---|---|---|---|---|
| Imagery flown 2012 to 2016 | 51 | 4.0% | 20 | 35 | 42 | 4 | +0.8% |
| Imagery flown 2019 | 19 | 5.5% | 7 | 9 | 13 | 2 | +0.9% |
| Imagery flown 2021 to 2024 | 47 | 5.0% | 12 | 24 | 35 | 6 | +3.1% |
| Imagery quality HIGH | 94 | 4.5% | 28 | 57 | 72 | 11 | +0.9% |
| Imagery quality MEDIUM | 23 | 5.0% | 11 | 11 | 18 | 1 | +2.5% |
| Clear roofs | 72 | 4.6% | 25 | 41 | 57 | 6 | +2.6% |
| Tree-covered roofs | 45 | 4.1% | 14 | 27 | 33 | 6 | -0.3% |

Imagery years of the traced properties: 2012: 1, 2015: 26, 2016: 47, 2019: 27, 2021: 17, 2022: 7, 2023: 41, 2024: 1.

## The 12 roofs more than 20% off

Each was looked at as an aerial picture with Google's building outline and the app's trace drawn on it.

| Cause | Roofs | What was seen |
|---|---|---|
| Trees hide much of the roof | 4 | Google's outline covers only the visible part; the trace is 25 to 58% under |
| Wrong or partial building, with the address point 20 m or more from the building or only approximately located | 3 | Two addresses are outside or at the edge of Google's data and a neighbouring house was traced; one is a commercial flat-roofed building traced as a single section |
| Google's outline joins two buildings | 1 | The trace is 65% over |
| The report splits one building into two structures | 1 | The app's main building matches the report's total within 3%, and reads 31% over its largest structure |
| The building in Google's 2016 picture is smaller than both the report and the adjuster sketch | 1 | Cause not established (the home may have been replaced since) |
| Trace matches the building in the picture; the report is 24% smaller | 1 | Cause not established (attached covered areas the report may leave out) |
| Not established | 1 | 24% under |

- A first scoring pass counted 15 such roofs. Four were scoring faults and are corrected above: three reports list several structures and were compared wrongly, and one report is filed under a different house number from the one it prints.
- Warning rules tried on these results: "address point more than 20 m from the building, or not located to the rooftop" flags 4 roofs, 3 of them among the 12. Tree cover of 10% or more, flat share, imagery year and imagery quality do not separate the large misses from the rest.

## What the numbers say

- About three traced roofs in four land within 10% of the report, with a median near 4.5%. About one in ten is more than 20% off. These are agreements on the roofs that have a report and were traced; they are not an error rate for all roofs.
- Most large misses start with Google's data (trees over the roof, the wrong building, a joined outline), not with the tracing of a visible roof.
- The two references disagree with each other by a median of 2.0% on the same roof, so differences of that size are within reference noise.
- No engine parameter was changed after seeing these numbers.

## Not done

- Line lengths (ridge, hip, valley, eave, rake) were collected from the Roofr and EagleView reports but are not scored here.
- No roof was checked on site, and the references' imagery dates were not reconciled with Google's.
- Three of the large misses have no established cause, and no fix or warning has been built yet.
- 10 attachments over 12 MB could not be downloaded; 99 other PDFs (letters, policies, bids) were not read because their names did not suggest an estimate or report.

## Rerun

```
python3 -I bench/reference/parse_reports.py <pdf dir> <text dir> bench/private/email/parsed.jsonl
python3 -I bench/reference/build_refs.py bench/private/email bench/private/truth
Key=<google key> node bench/reference-run.mjs --list bench/private/email/list-all.json --out bench/private/email/results --base <second engine dir>
python3 -I bench/reference/score_refs.py bench/private/email
```
