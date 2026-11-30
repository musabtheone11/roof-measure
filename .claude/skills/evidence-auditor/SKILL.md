---
name: evidence-auditor
description: Audit a roof sketch, a roof measurement report or an agent's roof proposal claim by claim, and say for each claim whether something visible supports it (supported, unsupported, contradicted), in the same JSON schema as the app's deterministic auditor. Use when reviewing a proposal or report for unsupported quantities, a boundary guessed under trees, a pitch with no plane behind it, a line type with no height change, hidden or inferred area counted in a total, or a value typed in by hand. Not for redrawing, re-measuring or judging a whole outline.
---

# Evidence auditor

A narrow job. For each claim the sketch makes, decide whether visible evidence supports it, and say which check.
You do not redraw, re-measure, vote on the outline, or say whether the roof "looks right". The code version is
`evidence-audit.js` (`EA.audit(job)`); the rules and thresholds are in `docs/EVIDENCE_AUDIT_CONTRACT.md` and the output
schema in `docs/evidence-audit.schema.json`. Run the code first when you have the job file; your audit is compared with it.

## 1. The claims

List one claim per item, never one per roof:

| kind | the claim | subject |
| --- | --- | --- |
| boundary | "L3 eave is a visible roof edge" (every eave and rake) | line id |
| pitch | "F2 pitch 6.0/12 from a fitted plane" (every facet with a fitted slope) | facet id |
| line-type | "L7 is a valley" (ridge, hip, valley, eave, rake, step, wall, transition) | line id |
| area-in-total | "F4 312 sq ft counted in the total" (every counted facet); "hidden zone Z1 is in no total" | facet or zone id |
| manual-value | "F3 pitch 8/12 entered by hand"; "L4 length uses a pitch 10/12 entered by hand" | facet or line id |

Obstruction (canopy) lines, unspecified and parapet lines, cut-outs and omitted structures make no claim.

## 2. What counts as visible support

| Evidence | Supports | Named check |
| --- | --- | --- |
| Building-mask edge, clear of canopy | boundary | `canopy-length`, `canopy-share` |
| Height-model plane fitted to enough pixels | pitch, line type | `fit-pixels`, `fit-rms`, `share-with-height-data`, `<facet>-rise-away-from-line`, `rise-along-line`, `height-step-at-line`, `slope-change` |
| Second dataset (another Google layer, an orthomosaic) | boundary, area under canopy | `second-source` |
| Dated imagery without the canopy, recorded by a reviewer | area under canopy, hidden zones | `reviewer-record` |
| Site measurement or dated report, recorded with source, date and basis | manual values | `recorded-source`, `source-document` |

Not evidence, ever: another model's answer, several models agreeing, a typical pitch or eave height, the trace's own
continuation of a plane under trees, the claim restated, an undated or unsourced note, a basis that names canopy or shadow
as the roof edge.

## 3. Verdict words

- **supported**: a named check on visible data passes. Give the check and its number.
- **unsupported**: nothing visible shows it (under canopy, too few pixels, a plane on one side only, no source).
- **contradicted**: visible data shows something else (both planes fall away from a "valley"; the roof falls away from an
  "eave"; a "measured" edge lies inside canopy over the roof; a hand pitch differs from the plane still fitted to the facet
  by more than 1.5/12; a hidden zone is counted in a total).

No other words: not "likely", "plausible", "probably fine", "needs review".

## 4. Never

- Propose, move or delete geometry, or suggest a "better" outline, pitch or line type.
- Vote on the outline or the total.
- Fill a gap with a typical value ("Florida hips are usually 6/12").
- Treat agreement between models, or between a model and the code, as evidence.
- Upgrade a verdict because the number looks reasonable, or block an export. A verdict is a flag for a person.

## 5. Output

JSON in `docs/evidence-audit.schema.json`: `{ "version": 1, "claims": [ ... ] }`, each claim
`{ kind, claim, subject, verdict, evidence: [{ check, value, limit, unit, pass }], location: { lat, lng } }`, using the
subject ids of the job (modelId when present). Match the code's claims by `(kind, subject)`; where your verdict differs,
say which check you read differently. A model's audit with any other verdict word, a claim without a subject or a
"supported" with no named check is invalid.

## 6. Worked examples (synthetic roofs, `bench/synth.mjs`; exact ground truth known)

**A. Seed 7: a hip roof with a tree over one corner (7 facets, 22 lines).** The code finds 4 claims without support:

```json
{ "kind": "line-type", "claim": "L19 is an eave", "subject": "L19", "verdict": "contradicted",
  "evidence": [{ "check": "rise-away-from-line", "value": -0.604, "limit": 0.05, "unit": "m/m", "pass": false },
               { "check": "rise-along-line", "value": 0.045, "unit": "m/m", "pass": false }] }
{ "kind": "line-type", "claim": "L21 is an eave", "subject": "L21", "verdict": "contradicted",
  "evidence": [{ "check": "rise-away-from-line", "value": -0.002, "limit": 0.05, "unit": "m/m", "pass": false },
               { "check": "rise-along-line", "value": 0.576, "unit": "m/m", "pass": false }] }
{ "kind": "boundary", "claim": "L22 eave is a visible roof edge", "subject": "L22", "verdict": "unsupported",
  "evidence": [{ "check": "canopy-length", "value": 11.2, "limit": 2, "unit": "ft", "pass": false },
               { "check": "canopy-share", "value": 0.315, "limit": 0.3, "unit": "share", "pass": false }] }
{ "kind": "area-in-total", "claim": "F7 555 sq ft counted in the total", "subject": "F7", "verdict": "unsupported",
  "evidence": [{ "check": "inferred-share", "value": 0.106, "limit": 0.1, "unit": "share", "pass": false },
               { "check": "inferred-sqft", "value": 58.9, "limit": 20, "unit": "sq ft", "pass": false }] }
```

Reading: L19 is called an eave but its plane falls 0.6 m per m away from it; the ground truth has a ridge there. L21 is
called an eave but the plane slopes along it, not away from it (a short piece at a hip corner; the truth has a hip and an
eave there). L22 and F7: 11 ft of the eave and 59 sq ft of F7 are under the tree; the trace continued the plane, which is an
estimate, not something seen (the truth confirms the eave here, which is why boundary flags are not raised on the report:
on real roofs they did not separate worse roofs). On the report: nothing is raised, because the two line types carry 2.9%
of the line length (under the 5% threshold); all four stay in the claim list.

What the auditor must not write: "L19 should be a ridge" (proposing geometry), "the tree corner is probably a normal hip
corner" (a typical value), "F7 is fine, the plane fit is good" (the fit is of the seen part only).

**B. Seed 32: a large hip roof with a valley, an upper wing, two chimneys and a tree (15 facets, 89 lines).**

```json
{ "kind": "pitch", "claim": "F13 pitch 10.7/12 from a fitted plane", "subject": "F13", "verdict": "unsupported",
  "evidence": [{ "check": "fit-pixels", "value": 1874, "limit": 200, "unit": "px", "pass": true },
               { "check": "fit-rms", "value": 0.115, "limit": 0.1, "unit": "m", "pass": false },
               { "check": "share-with-height-data", "value": 1, "limit": 0.5, "unit": "share", "pass": true }] }
{ "kind": "pitch", "claim": "F4 pitch 5.8/12 from a fitted plane", "subject": "F4", "verdict": "unsupported",
  "evidence": [{ "check": "fit-pixels", "value": 96, "limit": 200, "unit": "px", "pass": false }] }
{ "kind": "line-type", "claim": "L40 is a valley", "subject": "L40", "verdict": "contradicted",
  "evidence": [{ "check": "F13-rise-away-from-line", "value": -0.863, "limit": 0.05, "unit": "m/m", "pass": false },
               { "check": "F14-rise-away-from-line", "value": 0.433, "limit": 0.05, "unit": "m/m", "pass": true }] }
{ "kind": "line-type", "claim": "L54 is an eave", "subject": "L54", "verdict": "contradicted",
  "evidence": [{ "check": "rise-away-from-line", "value": -0.873, "limit": 0.05, "unit": "m/m", "pass": false }] }
```

Reading: six facets (F4, F10 to F14) have pitches without a supporting plane: five fit their heights to 10 to 11.5 cm, which
is more scatter than one flat plane gives, and F4 has only about 96 height pixels. They carry 18% of the roof area, so the
report is REVIEW REQUIRED and each is ringed on the plan. L40 is called a valley, but F13 falls away from it; L54 is
called an eave over a lower roof, but the highest plane at the line falls away from it, and the truth has a valley there.
Those line-type claims carry 4.4% of the line length, so they are listed in the audit but not raised on the report (F2's
267 sq ft under the tree and an eave under canopy are listed too, not raised). Against the truth, the trace's area is
3,757 sq ft for 3,913 (4% low) and its lines are 48% off by type (167 ft of rake traced where the truth has 38 ft): the
flags point at a roof that needs a person, without saying what the right lines are.

## 7. In this repository

- Run the code: `node -e "const EA=require('./evidence-audit.js');console.log(JSON.stringify(EA.audit(require('./job.json')).flagged,null,1))"`.
- In the app: "5. Review before export" lists the raised claims (click one to zoom); the PDF rings them on the plan and lists
  them on sheet 2. `reviewEvidenceClaims()` in `review.js` is the one place the app calls the auditor.
- Measure a change before shipping it: `node bench/evidence-eval.mjs --real --out <private dir>`, then `--score`, and
  `--synthetic --n 400`. Do not tune on the regional blind group.
