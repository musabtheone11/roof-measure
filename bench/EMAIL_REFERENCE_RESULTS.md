# Reference test: the app against measurement reports and adjuster estimates from company email

Run 2026-11-29 on branch `fix/autotrace-accuracy` (engine with the five tracer fixes). Addresses, documents and the property table are private (`bench/private/email/`, git-ignored). These are differences from printed report quantities, not verified accuracy: the reports were not independently checked against the roofs, and source dates differ.

## What was collected

- Mailbox search by month for measurement reports and for adjuster, insurer and claim estimates: 1,040 threads, 814 PDFs kept, 142 exact duplicates.
- A script read the Roofr, GAF QuickMeasure, EagleView and Xactimate-layout PDFs. 107 scans and unusual layouts were read by reviewers from the page images.
- An independent spot-check of 35 scripted readings found every Roofr (8) and GAF (6) value correct and three faults that were then fixed and re-checked: shingle lines with "felt" on the same line were dropped, EagleView hips took the combined ridge+hip figure, and an insurer's sample-guide page was read as data.
- 180 properties have a usable reference: 126 with a measurement report, 103 with an adjuster or insurer estimate, 45 with both. This includes the 48 properties collected earlier from the shared Drive.
- The contractor's own estimates and the app's own reports are excluded as references.

## How it was run

- Each address was geocoded and traced from Google Solar data with `bench/reference-run.mjs`. The list given to the tracer holds addresses only.
- The app's figure is the main building's sloped area. The total over every building it traced on the lot is shown as a second row.
- Adjuster estimates are scored only when the document's roof total is consistent and the removal squares match it ("whole roof"). Partial repairs and documents whose own totals disagree are not scored.
- The engine live on `main` and this branch give the same area on every roof: the five fixes change line types, not area.

## Result: sloped roof area

168 of 180 properties were traced. 12 were refused by the app: 10 because Google's imagery (2012 to 2019) shows no building outline at the address, 2 because the building mask did not support the selected roof.

| Compared with | Roofs | Median difference | Within 3% | Within 5% | Within 10% | Over 20% | Median signed |
|---|---|---|---|---|---|---|---|
| Measurement report, main building | 118 | 4.5% | 39 | 68 | 86 | 15 | +0.8% |
| Measurement report, all buildings on the lot | 118 | 4.7% | 34 | 61 | 80 | 17 | +1.9% |
| Roofr | 69 | 4.7% | 22 | 37 | 49 | 9 | +1.1% |
| GAF QuickMeasure | 47 | 4.0% | 15 | 29 | 35 | 6 | +0.8% |
| EagleView | 4 | 6.2% | 2 | 2 | 2 | 1 | -0.8% |
| Adjuster estimate, whole-roof scope | 44 | 5.4% | 11 | 19 | 25 | 8 | +0.2% |
| Adjuster sketch, no removal line read | 24 | 6.0% | 7 | 9 | 20 | 2 | +1.9% |
| For scale: adjuster sketch against measurement report, same roof | 35 | 2.0% | 20 | 26 | 29 | 3 | +0.9% |

In squares against the measurement report: median difference 1.38 SQ; 45 of 118 within 1 SQ, 74 within 2 SQ, 22 more than 5 SQ off.

### By Google imagery

| Compared with | Roofs | Median difference | Within 3% | Within 5% | Within 10% | Over 20% | Median signed |
|---|---|---|---|---|---|---|---|
| Imagery flown 2012 to 2016 | 51 | 4.0% | 20 | 35 | 41 | 5 | +0.8% |
| Imagery flown 2019 | 20 | 7.4% | 5 | 8 | 11 | 3 | -1.5% |
| Imagery flown 2021 to 2024 | 47 | 4.5% | 14 | 25 | 34 | 7 | +2.3% |
| Imagery quality HIGH | 94 | 4.4% | 30 | 58 | 71 | 12 | +0.8% |
| Imagery quality MEDIUM | 24 | 6.3% | 9 | 10 | 15 | 3 | +1.0% |
| Clear roofs | 73 | 4.6% | 24 | 41 | 54 | 8 | +1.8% |
| Tree-covered roofs | 45 | 4.0% | 15 | 27 | 32 | 7 | -0.3% |

Imagery years of the traced properties: 2012: 1, 2015: 26, 2016: 47, 2019: 28, 2021: 17, 2022: 7, 2023: 41, 2024: 1.

## What the numbers say

- Two groups. About three roofs in four land within 10% of the report, with a median near 4.5%. About one in eight is more than 20% off.
- The large misses are mostly under-measurements where the trace covers part of the building. In those cases Google's own roof figure for the building is also far below the report, so the outline the app starts from is incomplete.
- The two references disagree with each other by a median of 2.0% on the same roof, so differences of that size are within reference noise.
- No engine parameter was changed after seeing these numbers.

## Not done

- Line lengths (ridge, hip, valley, eave, rake) were collected from the Roofr and EagleView reports but are not scored here.
- No roof was checked on site, and the references' imagery dates were not reconciled with Google's.
- The large misses were not individually diagnosed.
- 10 attachments over 12 MB could not be downloaded; 99 other PDFs (letters, policies, bids) were not read because their names did not suggest an estimate or report.

## Rerun

```
python3 -I bench/reference/parse_reports.py <pdf dir> <text dir> bench/private/email/parsed.jsonl
python3 -I bench/reference/build_refs.py bench/private/email bench/private/truth
Key=<google key> node bench/reference-run.mjs --list bench/private/email/list-all.json --out bench/private/email/results --base <second engine dir>
python3 -I bench/reference/score_refs.py bench/private/email
```
