# Evidence audit contract

One narrow job: for each claim a roof sketch (or an agent's proposal) makes, say whether something visible supports it.
It is not a review of the whole roof, it does not vote on an outline, and it does not propose geometry.

- Code: `evidence-audit.js` (`EA.audit(job)`), loaded by the app after `roofmodel.js`. Pure and deterministic.
- Output schema: `docs/evidence-audit.schema.json` (version 1). A person's or a model's audit uses the same schema, so it can be
  compared with the code's audit claim by claim.
- Skill for people and models: `.claude/skills/evidence-auditor/SKILL.md`.
- Tests: `bench/evidence-audit-test.mjs` (made-up geometry). Usefulness: `bench/evidence-eval.mjs` (results below).

## Why a separate file

`RM.auditEvidence` in `roofmodel.js` checks provenance records: who recorded a quantity, from what source and date, and
whether the record still matches the geometry. This auditor checks what the traced data itself shows (the fitted planes, the
canopy outlines, the hidden zones), so it needs geometry that `auditEvidence` never reads. It reuses `roofmodel.js` for every
coordinate and measurement rule and does not repeat its rules: the canopy/shadow basis-text rule, stale evidence, the
plane-height conflict at shared corners and the geometry audit stay where they are.

## Input

The job the app saves (`serialize()`), or the same fields from any proposal:

| Field | Used for |
| --- | --- |
| `facets[]`: `modelId`/`name`, `path` [{lat,lng}], `pitch`, `slope`, `rms`, `plane` [a,b,c], `status`, `inferredSqft`, `evidenceKind`, `confirmedBy`, `excluded`, `omit`, `verify`, `reportedPitch`, `measurementEvidence`, optional `fitPx` | pitch, area, manual values, line owners |
| `edges[]`: `modelId`, `type`, `path`, `factor`, `status`, `obscuredFt`, `facets` (owner names), `pitch`, `confirmedBy`, `measurementEvidence` | boundary, line type, manual values |
| `trace.ref` {lat,lng,kx,ky} | the frame the planes are fitted in (z = a·E + b·N + c, metres) |
| `trace.obstruction.trees[]` {kind: overlap/near, path} | canopy outlines |
| `trace.hiddenZones[]` {id, path} | zones that must be in no total |
| `acceptedHidden[]`, `source` | reviewer records, source documents |

Without `trace.ref` there are no usable planes, so plane-based claims come out unsupported.

## Output: one record per claim

```json
{ "kind": "line-type", "claim": "L13 is an eave", "subject": "L13", "verdict": "contradicted",
  "evidence": [{ "check": "rise-away-from-line", "value": -0.923, "limit": 0.05, "unit": "m/m", "pass": false }],
  "location": { "lat": 30.0001, "lng": -81.0002 }, "weight": 4, "unit": "ft" }
```

Verdicts, and only these three:

- **supported**: a named check on visible data passes.
- **unsupported**: nothing visible shows it (too little data, under canopy, one side only, a value with no source).
- **contradicted**: the visible data shows something else (the planes fall away from a "valley", a "measured" edge lies
  inside canopy over the roof, a hand pitch differs from the plane still fitted to that facet, a hidden zone is counted).

## Claims and checks (thresholds are all in `EA.T`)

| Kind | Claim | Supported when | Contradicted when |
| --- | --- | --- | --- |
| boundary | an eave or rake is a visible edge | less than 2 ft and less than 30% of it is under canopy over the roof (the tracer's obscured length, or samples 0.3 m inside an `overlap` canopy outline), or it was located on a second dataset | it is recorded as measured but 60% or more lies inside canopy over the roof |
| pitch | a fitted pitch has a plane behind it | at least 200 height pixels (2 m², estimated from the seen plan area unless the tracer records `fitPx`), fit rms at most 0.10 m, at least half the facet seen | (none: plane-height conflicts are `roofmodel.js`'s rule) |
| line-type | ridge, hip, valley, eave, rake, step, wall, transition | the planes on each side show the height change the type implies: ridge/hip both fall away by at least 0.05 m per m, valley both rise; eave: the roof rises away from it (or a flat plane's level edge); rake: at least half of the slope runs along it; step/wall: the two planes differ by at least 0.3 m on the line; transition: they meet within 0.15 m and change slope | the opposite height change (a "valley" both planes fall away from; an "eave" the roof falls away from or that runs up the slope; a "rake" along a level edge; a step/wall whose planes meet within 0.1 m; a "transition" with a 0.3 m break) |
| area-in-total | area counted in the total was seen | less than 10% (or less than 20 sq ft) of the facet is inferred under canopy, or the inferred part came from a second dataset or a reviewer's record; the facet is not unresolved; a hidden zone is covered by counted facets for less than 25% and 10 sq ft | a hidden zone is counted (unless a reviewer recorded a source for it) |
| manual-value | a pitch typed in by hand, the job default, or a line pitch override | a current `measurementEvidence` record with source, date and basis (status measured), or a source document's pitch | a hand pitch differs by more than 1.5/12 from a plane still fitted to the facet |

A line's owners are its recorded `facets`; a hand-drawn line with none takes the facets whose outline lies within 0.3 m of it.
For an eave or rake over a lower roof, the roof it bounds is the plane highest at the line.

## Effect on the report: flag, never block

Flagged claims become REVIEW REQUIRED reasons (`code` `evidence-unsupported` or `evidence-contradicted`, with `id` = subject
and `quantity` = kind), so sheet 2 groups them and names the plan keys and facets, and an open orange ring marks each one on
the plan, the legend and the map. They never stop an export, never change a printed quantity and never reach the geometry
gate (`reviewGeometryGate`). A kind is raised on a roof only where its flagged claims carry at least 5% of that kind's
quantity (area or length); a counted hidden zone is raised at any size. Every claim stays in `EA.audit(...).claims`, and
`EA.reasons(result, { all: true })` returns every flagged one.

What is raised was decided by the measurement below (`EA.SHOW`):

| Kind | Raised on the report | Why |
| --- | --- | --- |
| line-type | yes | separates worse roofs on real and synthetic roofs |
| pitch | yes, as weak evidence | weak on real roofs (p 0.07 to 0.11), strong on synthetic roofs |
| area-in-total | contradicted only | inferred area did not separate; it is already the report's "estimate" reason |
| manual-value | yes | traced roofs carry no hand values, so it could not be measured; it is a plain rule |
| boundary | no | did not separate, before or after its one retune |

## Is it useful? Measured 2026-11-30

Real roofs: the 125 email-reference properties with cached rasters, traced with the current engine (no paid calls,
`--jobs 3`); 117 traced, 8 refused by the engine (old imagery with no building, or a mask that does not support the roof).
Reference: the first measurement report on file for each property (fixed before the trace is looked at), main structure
area, and eave + rake + ridge + hip + valley lengths. Area error = |traced − reference| / reference. Line error = sum of
|traced − reference| over those five types / sum of the reference. The regional `blind` group (13 of these roofs) was never
used to choose or retune anything. AUC = chance a flagged roof has the larger error than an unflagged one (0.5 = no
information); p = one-sided permutation test of the AUC (2,000 shuffles). False alarm = flagged roof within 3% area.

Development roofs (104, not blind). Rates are % of roofs; error columns read flagged / not flagged:

| Flag | flagged % | raised % | n | median area err % | median line err % | area err over 10% | false alarms | AUC area / line | p area / line |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| any raised flag |  | 56.7 | 59 / 45 | 5.5 / 4.0 | 25.2 / 17.4 | 19 / 7 | 17 | 0.61 / 0.69 | 0.028 / 0.001 |
| line-type | 41.3 | 41.3 | 43 / 61 | 5.5 / 4.5 | 25.3 / 19.0 | 15 / 11 | 11 | 0.62 / 0.68 | 0.023 / 0.001 |
| pitch | 30.8 | 30.8 | 32 / 72 | 6.0 / 4.3 | 25.9 / 20.3 | 12 / 14 | 11 | 0.58 / 0.60 | 0.106 / 0.067 |
| boundary | 42.3 | 0 | 44 / 60 | 4.5 / 4.6 | 23.9 / 21.9 | 12 / 14 | 14 | 0.50 / 0.51 | 0.536 / 0.474 |
| area-in-total | 24.0 | 1.0 | 25 / 79 | 4.5 / 4.6 | 25.1 / 20.9 | 8 / 18 | 8 | 0.55 / 0.56 | 0.245 / 0.208 |
| manual-value | 0 | 0 | 0 / 104 | | | | | | |

Blind roofs (13): any raised flag 6 / 7 roofs, median area error 4.5% / 3.5%, line error 18.7% / 18.9%, AUC 0.60 / 0.36
(p 0.30 / 0.82). Line-type alone: 5 / 8 roofs, AUC 0.57 / 0.25. **The blind group does not confirm the separation**; it is
13 roofs, too few to show it or rule it out.

Synthetic roofs (`bench/synth.mjs`, seeds 1 to 400, 233 non-degenerate roofs with exact ground truth; area errors are small
there, so nearly every flagged roof is a "false alarm" by area and line error is the useful measure):

| Flag | flagged % | n | median area err % | median line err % | AUC area / line |
| --- | --- | --- | --- | --- | --- |
| any raised flag |  | 64 / 169 | 2.2 / 0.8 | 20.7 / 7.1 | 0.79 / 0.86 |
| line-type | 11.6 | 27 / 206 | 2.0 / 0.9 | 24.6 / 8.0 | 0.71 / 0.87 |
| pitch | 22.7 | 53 / 180 | 2.2 / 0.8 | 20.6 / 7.6 | 0.82 / 0.82 |
| boundary | 21.9 | 51 / 182 | 1.5 / 0.8 | 18.2 / 7.6 | 0.67 / 0.76 |
| area-in-total | 11.2 | 26 / 207 | 1.8 / 0.9 | 18.8 / 8.1 | 0.71 / 0.69 |

Boundary and area-in-total only fire on synthetic roofs with trees, and trees make every error larger. Within the 85
synthetic roofs with canopy, boundary separates nothing (AUC 0.55 / 0.57) and area-in-total little (0.61 / 0.49), while
pitch (0.67 / 0.78) and line-type (0.55 / 0.79) still do.

Claims checked on the 117 real roofs: pitch 1,064 supported / 97 unsupported; area 1,201 / 95 / 1 contradicted; boundary
3,015 / 352 / 8 contradicted; line type 5,507 / 183 / 448 contradicted. Checked against synthetic ground truth (seeds 1
to 60, truth lines within 0.6 m of the line's middle): of 49 contradicted line types, 19 sit where the truth has only other
types (for example an "eave" over a lower roof where the truth is a hip or valley), 24 where the truth has the same type
(mostly short fragments at hip corners whose owning plane is the neighbour's) and 6 with no truth line nearby. So a
contradicted line type is a pointer to look, not a finding that the type is wrong.

### What was tuned, once

Thresholds were set from the data's resolution before the comparison (10 cm pixels, about 5 cm DSM noise, 0.5 m crease
rounding, the tracer's own 30% canopy rule). After the first comparison:

- boundary: retuned once to count only canopy recorded over the roof (a tree beside the house touches the eave line in plan
  without hiding it). This changed no roof-level flag (the tracer's obscured length dominates), so boundary is not raised.
- area-in-total: unsupported inferred area is not raised (it did not separate and is already listed as the report's
  estimate); a counted hidden zone still is.
- Nothing else changed, and the blind group was not looked at until the end.

## The 12 cm shared-edge gate (main, `reviewGeometryGate`)

On the same 117 real roofs main's blocking gate fires on 35 (30%); 31 of them only because of `shared-edge-off-facet`
(34 roofs have that error; 2 have a self-intersection, 2 a duplicate line). The worst distance of a shared line from its
owning facet is not a near miss of 12 cm: median 1.73 m (quartiles 0.69 m and 2.64 m, maximum 16.5 m), which points at the
tracer's line-ownership record rather than at the outlines. Blocked roofs are not clearly worse by area: median area error
5.5% vs 4.5%, AUC 0.55 (p 0.22); by lines 27.8% vs 20.2%, AUC 0.62 (p 0.024). **12 of the 35 blocked roofs are within 3%
of the reference area**; the gate would stop those reports outright.

Recommendation: make `shared-edge-off-facet` a REVIEW REQUIRED flag naming the line (like the evidence flags), keep
self-intersection and other errors that change a total as blocking, and fix the ownership record in the tracer. The
evidence auditor does not replace that rule cleanly (it checks the height change across a line, not whether the line lies
on its owners' outlines; 24 of the 34 roofs are also flagged by it), so the rule is unchanged in this branch.

## For the lab's critic role

Give the critic this job and nothing wider:

1. Input: the job fields above (no imagery, no address), plus the code's claim list.
2. For each claim, return a record in the schema with a verdict and the named checks it used. Allowed support: a mask edge,
   a height-model plane, a second dataset, dated imagery without canopy, a site measurement, a source document. Anything
   else (another model's opinion, a typical value, the claim itself) is not evidence.
3. Disagreements with the code's verdict, by `(kind, subject)`, go to a person with both records side by side. Agreement
   between models is never evidence, and the critic never proposes geometry.
