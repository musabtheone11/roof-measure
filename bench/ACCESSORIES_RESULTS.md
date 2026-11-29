# Roof accessories from aerial rasters: what the app can and cannot count

Question: when a roof report is pulled the app holds three Google Solar rasters (aerial RGB, height model, building
mask, all at 0.1 m per pixel) and its own traced facets. Can it count pipe jacks, vents, skylights, chimneys, dishes
and solar panels from them? The counts were checked against what insurance adjusters print in their estimates.

**Answer: no category is reliable enough to print in a report. Nothing was wired into the app.**

All numbers below are counts of properties; no customer data is in this file. Private inputs and outputs are under
`bench/private/accessories/`.

## 1. The answer key (`bench/reference/accessories_refs.py`)

The script reads every insurer estimate and records the quantity printed for each accessory category. The counting
rule (one physical item counted once) is in the script's header; `accessories_refs_test.py` checks it on made-up text.

| | properties |
|---|---|
| with at least one insurer estimate | 103 |
| with a whole-roof insurer estimate whose line items could be read: **usable answer key** | **60** |
| ... of those, traced by the app from cached rasters (scored below) | 58 |
| only partial repairs (kept separately, not a reference) | 30 |
| removal quantity printed but no roof total to compare it with (scope unknown, not used) | 9 |
| whole-roof but no itemised accessories could be read (lump-sum bid, earlier transcriptions) | 4 |

Categories present in the 60 keys (a category the estimate does not mention is unknown, not zero):

| category | properties that list it | typical value |
|---|---|---|
| pipe jack | 60 | 2 to 7, median 4 |
| off-ridge vent | 45 | 1 to 8, median 3 |
| exhaust cap | 33 | 1 to 6, median 1 |
| satellite dish | 21 | 1 to 3 |
| ridge vent (LF) | 16 | 16 to 144 LF |
| chimney | 16 | 1 |
| turtle / box vent | 10 | 1 to 2 |
| solar panel | 6 | 20 to 68 |
| power attic vent | 5 | 1 to 4 |
| skylight | 3 | 1 to 3 |
| turbine | 1 | 2 |

So the key is usable for pipe jacks, off-ridge vents and exhaust caps; thin for dishes, ridge vent, chimneys and
turtle vents; and too small to judge anything for solar panels, power vents, skylights and turbines.

Spot check: 15 estimates (one per property, picked at random) were read by hand from their text. The first version of
the script got 13 of 15 exactly right. The two misses were rule bugs (a flue cap and a chase cover counted as two
chimneys; a "skylight labor minimum" counted as a skylight); both were fixed. A second random 15 from other
properties were then read: 15 of 15 exactly right. All 30 match the current script.

Limits of the key: 6 of the 60 come from scanned estimates whose item table was read from the page images by hand;
1 property has two whole-roof estimates that disagree (flagged, latest used); the earlier hand transcriptions of 23
estimates kept measurement lines only and are not used; an adjuster may leave out items that are not being replaced.

## 2. The detector prototype (`bench/accessories-detect.mjs`)

Evidence used, inside the traced facets only: objects standing proud of the facet's fitted plane in the height model,
and compact patches that differ from the surrounding roof in the aerial image, classed by physical size. Two versions
were scored and then the work stopped; the thresholds were not tuned to the key. It passes its own check on a made-up
clean roof (`accessories-detect-test.mjs`), so the failures below are the imagery's, not a broken script.

Bar for printing a category in a report: on roofs not looked at during design, exact on at least 70% and within one
on at least 90% of the roofs where the estimate lists it, better than always guessing the median, found on at most
10% of roofs where the estimate lists none, and at least 20 roofs listing it.

Final version, 58 roofs:

| detector output | compared with | roofs listing it | exact | within one | mean abs. error | error of "always the median" | found where the estimate lists none |
|---|---|---|---|---|---|---|---|
| off-ridge vent | off-ridge vent | 44 | 9 (20%) | 21 (48%) | 1.73 | 0.89 | 11 of 14 |
| skylight | skylight | 3 | 1 | 1 | 1.33 | 0.67 | 18 of 55 |
| chimney | chimney | 16 | 8 (50%) | 13 | 0.69 | 0.00 | 19 of 42 |
| other raised object | turbine + power vent + dish | 23 | 5 | 20 | 0.96 | 0.30 | 11 of 35 |
| small spot | pipe jack + exhaust cap + turtle vent | 58 | 3 (5%) | 10 (17%) | 5.24 | 1.09 | - |

On the 48 roofs not looked at during design: off-ridge 7 exact and 18 within one of 39; chimney 5 exact of 13;
spots 3 exact and 6 within one of 48. The first version was worse (off-ridge 6 exact of 39 on 52 roofs; about 30
spots per roof against 4 to 6 real pipes and caps).

By imagery year (exact / roofs listing the category):

| imagery flown | roofs | off-ridge vent | chimney | small spots |
|---|---|---|---|---|
| 2015-2016 | 28 | 6 / 23 | 2 / 6 | 2 / 28 |
| 2019-2022 | 17 | 1 / 13 | 2 / 4 | 0 / 17 |
| 2023-2024 | 13 | 2 / 8 | 4 / 6 | 1 / 13 |

Newer imagery is not better. 9 of the 58 are medium-quality imagery (coarser); they are no better either.

Not attempted, with the reason:
- **Ridge vent (LF)**: a shingle-over ridge vent looks like ridge cap from above. Not visible at any resolution.
- **Solar panels**: 6 estimates list panels; the imagery of 5 of those roofs shows no panels (flown before they were
  installed). One roof cannot score a detector.
- **Turbine, power vent**: 1 and 5 roofs in the key.

Every category fails the bar. The detector is worse than guessing the median for every category it reports.

## 3. Why

- **A pipe jack is one or two pixels.** A 5 to 10 cm pipe at 10 cm per pixel is a speck no different from shingle
  texture, a stain or a leaf. Small specks number 0 to 26 per roof (median 7) against 2 to 7 real pipes.
- **The height model is smoothed.** Its residual on a plain roof plane wanders by about 10 cm over a metre or two. A
  vent 15 to 25 cm high does not register. Only objects about 0.5 m across and 0.3 m high do (chimneys, some dishes),
  and so do dormers, tree limbs and trace errors.
- **The aerial image is not registered to the facets to better than about a metre** (it is not a true orthophoto), so
  "inside this facet, away from its edges" cannot be decided for a small object.
- **The imagery is old.** For the 48 scored roofs with a dated estimate, the image was flown 3 to 11 years before the
  estimate (median 8). Dishes, solar panels and anything changed at a re-roof are simply not in it.
- **The key is a lower bound.** A count the adjuster left out reads as "found where none is listed".

What the imagery does show: reading 10 roofs by eye (high-quality imagery, not used in design), off-ridge vents
matched the estimate on 6 of the 8 roofs that list them and were within one on all 8; skylights and chimneys were
plain where present. This reading was not blind (the reader had seen the key), so it is a ceiling, not a score. It
says a person looking at the image can count off-ridge vents, skylights and chimneys; a size-and-contrast rule cannot.

## 4. What would make it work

1. **Counts entered by the inspector** (or taken from jobsite photos, which a separate effort is testing). This is the
   only source that sees pipe jacks, caps and ridge vent, and it is current.
2. **A reviewer marking accessories on the aerial image** in the app: click to place, pick the category. The eye check
   says this works for off-ridge vents, skylights, chimneys and (when the image is current) solar panels. The report
   would list them as "marked on aerial imagery flown <date>".
3. A learned detector on finer, current imagery (5 cm or better, a recent flight) could plausibly count off-ridge
   vents, skylights, turbines and solar panels. It needs a labelled set far larger than 58 roofs, and still would not
   see pipe jacks reliably or ridge vent at all.

If a block is added to the report later, the report rules apply: categories that cannot be seen print blank, never 0,
and anything taken from imagery is labelled with the imagery date and "review".

## 5. Reproduce

```
python3 -I bench/reference/accessories_refs_test.py
python3 -I bench/reference/accessories_refs.py bench/private/email <txt dir> bench/private/accessories/refs.json --truth bench/private/truth --hand bench/private/accessories/handread.jsonl
node bench/accessories-dump.mjs --list <[{slug,address}]> --out bench/private/accessories/dump      # traces from the cache, no paid request
node bench/accessories-detect-test.mjs
node bench/accessories-detect.mjs --dump bench/private/accessories/dump --out bench/private/accessories/detect --refs bench/private/accessories/refs.json
```
