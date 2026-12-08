# Handoff: Florida Roofing Trade Exam Guide

Status as of Dec 8, 2026, 3:23 PM ET. Bring this file and `roofing-guide-handoff.zip` into the coding session.

## 1. Goal

Musab is studying for the Florida Certified Roofing Contractor (CCC) Trade Knowledge exam: 80 questions, open book, 11 DBPR books, pass = 70% (56 right).

The deliverable is a study guide organized by roof type. **His target:** the guide answers **more than 90%** of practice questions it has never seen.

Method: agents take practice exams with the guide, the misses get folded back into the guide, and this repeats until the target is met.

## 2. Current deliverables (in the zip, `deliverables/`)

- `Roofing Exam Guide by Roof Type.pdf`: 97 pages.
- `Roofing Exam Guide by Roof Type.txt`: 3,310 lines, the same content as plain text.

Layout:

- **Page 1:** contents.
- **Chapter 0:** Start here.
- **Chapters 1 to 16:** one per headline:

| # | Chapter | # | Chapter |
| --- | --- | --- | --- |
| 1 | Math | 9 | SPF and coatings |
| 2 | Asphalt shingles | 10 | Metal roofing |
| 3 | Wood and slate | 11 | Flashing and edge metal |
| 4 | Tile | 12 | Gutters and drains |
| 5 | Low-slope basics | 13 | Waterproofing |
| 6 | BUR | 14 | OSHA |
| 7 | Mod bit | 15 | Code and HVHZ |
| 8 | Single-ply | 16 | Walker's |

- **Inside each chapter, in this order:**
  1. "Minimums and maximums" table (Item, Min, Max, Source), plus a "Min and max from the practice keys" table.
  2. Rule sections (tables and bullets).
  3. Red HVHZ, amber Trap and green OSHA boxes.
  4. "Practice-test questions" tables (Question, Answer, Where), split by sub-topic.
- **"Quick lookup tables":** every rule table, regrouped by chapter. Min/max and practice tables are left out of this section.
- **Last page:** A to Z index.

## 3. Scores so far

| Round | Agents | Reference | New questions | Guide covers | Right when covered | Guide-backed /80 | As graded |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 4 | 11-page summary (+ add-on) | 479 | 43% (51%) | 92% | 32 (38) | 66% (71%) |
| 2 | 22 | 15-page sheet | 1,108 | 47.5% | 89% | 34 | 83% (inflated) |
| 3 | 20 | 85-page guide | 1,002 | 47.3% | 92% | 35 | 77% |
| 3 check | 2 | 85-page guide | 160 old misses | 99% | 99% | 79 | 99% |

**What these numbers mean:**

- On questions it has already seen, the guide scores about 99%.
- On questions it has never seen, coverage has stayed at about 47% for two rounds. The reason is that each round's new questions come from a growing pool that is mostly not from the Florida books:
  - OSHA 30 decks
  - IRC (national residential code) and plumbing code
  - other states' exams
  - home inspector decks
- **Grading isn't comparable across rounds yet.** In rounds 2 and 3, some agents counted lucky guesses as right and others counted every guess as wrong. Round 4 adds one grading rule for all agents (see INSTRUCTIONS4.md).

**Weakest areas on new questions** (guesses credited at 25%):

| Area | Score |
| --- | --- |
| Safety | 47% |
| Code/HVHZ | 50% |
| Drains | 54% |
| Shingles | 54% |
| Metal | 56% |
| Waterproofing | 56% |
| Single-ply | 60% |
| BUR | 66% |
| Mod bit | 66% |
| Tile | 67% |
| Math | 82% |

**The lever for new questions is "miners", not more practice decks.** Miners pull every testable fact from public regulation text (OSHA 1926 on eCFR, the FBC on floridabuilding.org and codes.iccsafe.org, the RAS/TAS protocols) and from the book-derived notes in `practice4/src/`.

## 4. What's in the zip

```
guide/            source of the guide
  p1.md ... p6.md      chapter sources (chapters 0-1, 2-3, 4-5, 6-9, 10-12, 13-16)
  minmax.md            curated min/max rows per chapter (@@ N blocks)
  pt.json              generated practice-question rows (ch -> sub-topic -> [{q,a,b,id}])
  practice_facts.py    builds pt.json from round 2 + 3 results (routing, sub-topics, dedupe, book tags)
  build3.py            builds the PDF (contents, chapters, quick tables, A-Z index, 2-pass page numbers)
  to_txt.py            builds the .txt from the same sources
practice2/        round 2: INSTRUCTIONS2.md, merge2.py, merged2.json, old_bank.tsv, results/*.json
practice3/        round 3: INSTRUCTIONS3.md, merge3.py, merged3.json, bank_all.tsv, known_sources.md, results/*.json
practice4/        round 4 (not run yet): INSTRUCTIONS4.md, bank_all4.tsv (2,589 seen questions),
                  known_sources4.md (pages already used), src/ (book-derived notes: tabs and highlights per book,
                  per-book gap notes R*.md, Explained Study Guide and Source Index text)
deliverables/     current PDF and TXT
```

**All scripts use absolute paths under `/home/claude/...`.** Change them to the repo layout first: grep for `/home/claude` and swap in relative paths.

**Build dependencies:**
- Python 3: `markdown` (tables, sane_lists, md_in_html), `beautifulsoup4`, `pypdf`, `playwright`.
- Chrome at `/usr/bin/google-chrome`.
- Fonts: Fira Sans and Inter.

**Build:**
```
python3 guide/practice_facts.py          # -> guide/pt.json
python3 guide/build3.py out/guide.pdf     # PDF (two-pass page numbers, checks index and "see p." refs)
python3 guide/to_txt.py                   # TXT
```

## 5. Markdown conventions (chapter sources)

- `# N. Title`, then `@weight: ...` and `@books: ...` lines.
- `## Section` and `### Sub-section`, plus normal markdown tables.
  - Header `Item | Minimum | Maximum | Source` gets min/max styling.
  - Header `Question | Answer | Where` is a practice table. It is left out of the quick tables.
  - Columns named `Source`, `Cite`, `Section`, `Page` or `Where` print as small gray text.
- Callout boxes: `:::hvhz`, `:::trap`, `:::safety`, each on its own line and closed with `:::`.
- `{R159 p. 64}` makes a gray source tag. `{key}` means the fact came from a practice-test answer key, not a book.
- `<!--SVG-->` marks where the slope-triangle figure goes in chapter 1.
- Style:
  - Plain English, no em dashes.
  - Question paraphrases 15 words max.
  - No text copied word-for-word from copyrighted books. OSHA text is public domain.

## 6. The loop to run (round 4 onward)

Concurrency limit: 20 subagents. The ruflo swarm (`npx ruflo@latest swarm init / agent spawn / task create / memory store --namespace roofing-exam`) is only used to log the agents. The real work runs in Claude Code subagents.

Each round:

1. **Miners (8 agents)** write `practice4/facts/<agent>.json`, one row per fact: `{ch, section, fact, src, conflict}`. Assignments:
   1. OSHA 1926 Subparts M, X, L (eCFR text)
   2. OSHA C, D, E, F, H, I, K, P, CC 1408, Z (silica 1153, lead 62, asbestos 1101), and 1904
   3. FBC Building Ch. 15 (1501 to 1511), Ch. 1, FBC Existing Building 706, FBC Plumbing Ch. 11
   4. HVHZ 1512 to 1525, plus RAS and TAS
   5. Low-slope books (R157, RC&E low-slope) from `src/`
   6. Steep-slope books (R159, RC&E) from `src/`
   7. Metal and gutters (R160, R95, R158) from `src/`
   8. Waterproofing (R161) and Walker's (R38) from `src/`
2. **Exam takers (12 agents)** write `practice4/results/<agent>.json`. They use the round 4 grading rule:
   - A guess is right only when the answer choices were shown and elimination works.
   - A guess on a flashcard with no choices is wrong.
   - Focus split:
     - BUR; shingles and steep slope; single-ply and mod bit; metal, flashing and SPF; tile
     - OSHA falls; OSHA other; waterproofing and drains; FBC and HVHZ
     - decks and low-slope general; two mixed full-length sets (state exams; NRCA ProCert and IIBEC)
3. **Merge** with a `merge4.py`, copied from `merge3.py`:
   - Dedupe against `bank_all4.tsv`.
   - Report: coverage, accuracy when covered, guide-backed /80, as graded, strict (guesses at 25%), area-weighted by exam blueprint, and results per agent.
4. **Fold in the facts.** This needs new code: a script that reads `facts/*.json` and adds a "Book and code facts" section to each chapter, grouped by `section`.
   - Dedupe against the guide text.
   - Write a `conflicts.md` file for manual review, built from each fact's `conflict` field.
5. **Fold in the misses.** Add the round 4 merged results to `practice_facts.py`. It currently loads `merged2` and `merged3`.
6. **Hand corrections.** Apply them for every disputed key and conflict.
7. **Rebuild** the PDF and TXT. Copy the new TXT to `practice<N+1>/guide.txt`, update the bank, and run the next round.

**Stop when either of these happens:**
- **Target met:** "as graded" is at least 90% on 600 or more new questions, using the round 4 grading rule.
- **Pool exhausted:** the exam takers average fewer than 15 new questions each.

Report the strict number (guesses at 25%) next to it every time.

## 7. Known open items (found in round 3, not yet written into chapter text)

**Already in the practice tables but missing from the chapter rules:**

- **FBC Ch. 1 admin:**
  - final inspection timing
  - "most restrictive governs"
  - the building official interprets the code
  - alternative materials and modifications
  - 180-day temporary structures
  - keep work exposed until inspected
- **FBC 1507.1.1 underlayment:**
  - D8257 not allowed under wood shingles or shakes
  - two layers when deck joints aren't taped
  - metal caps at 170 mph and over
- **Wind:** the wind-borne debris region; the FM 4474 and UL 580 uplift tests.
- **FBC Existing Building 706 (reroof mitigation):**
  - 8d nails at least 2¼ in long
  - 4 in tape over sheathing joints
  - gable-end bracing within 6 ft of corners
- **FBC Plumbing Ch. 11 drains:**
  - Q = 0.0104 × A × i
  - strainer 4 in high
  - inlet area 1.5× (dome) or 2× (flat)
  - add half the wall area
  - scupper width ≥ drain circumference
  - secondary drains discharge separately
- **Sealants:**
  - movement classes 5, 12.5 and 25
  - depth rules
  - backer rod 25% oversize
  - joint width 4× the movement
- **Vegetated roofs:** extensive vs intensive; layer order and root barrier.
- **OSHA scaffold types:**
  - scissor lifts (1926.452(w))
  - outrigger scaffolds within 3 in of the work face
  - two-point platforms 20 to 36 in wide
  - stair steps 16 in wide
  - inspected by a competent person every shift
- **Other OSHA:**
  - ANSI ladder duty ratings
  - respirator fit test every year
  - SDS section 8
  - GFCI program and its tests
  - asbestos Class I limits
- **Tile:** weatherblock, pantile, high-temperature underlayment, foam adhesive, life spans, picture-frame nailing.
- **Shingles:** synthetic underlayment, hand-sealing, sealed roof deck, D3462 tear strength (1,700 g), single-shingle repair, ridge cap direction.
- **Slate:** thickness 3/16 to 1/2 in, slate hooks, valley metal 4 in under the slate.
- **Chimney:** the 3-2-10 rule.
- **Attic:** unvented attics; one type of exhaust vent per attic.

**Check in the books before trusting these** (they currently show as `key` or conflicts):

- Type I asphalt heating limit 475 F.
- Tile head lap: 2 in (FBC 1609.5.3 key) vs 3 in.
- Sheathing at 24 in spans: 7/16 in minimum (key) vs 5/8 in.
- FBC 1805.3.1: waterproof to 12 in above the max groundwater level.
- Steel expansion: 0.67 in per 100 ft per 100 F.
- Secondary drain sizing: 15-minute vs 1-hour rainfall.
- Kettle extinguisher: 20-B:C (key) vs 40-B:C (IFC 303.5).
- NRCA on OSB under tile.
- Polyiso R-value: 5.0 vs LTTR 5.6 to 6.0.
- Conductor head spacing: 40 ft (key).
- Ice barrier: 36 in vs 24 in inside the wall line.

## 8. Source notes for exam-taker agents

- **Free Florida decks are used up:**
  - Brainscape pages show only the first 15 to 24 cards of a deck.
  - Quizlet and Docsity refuse fetches.
  - Examzify S3 PDFs return 403.
- **Best remaining sources:**
  - open-exam-prep.com: practice pages (20 keyed questions each) and state study-guide pages. The keys sit in the page FAQ/quiz JSON.
  - Wayground: keys in the page data.
  - IIBEC sample PDFs: fetch with a cookie jar.
  - OSHA Harwood answer keys: fetch with WebFetch, because plain curl gets a 403.
- **Search budget:** WebSearch is shared, about 200 calls per turn across all agents, so cap each agent at 8.

## 9. Musab's preferences (apply in the coding session)

- **Chat replies:** terse and direct. No em dashes, no filler. End each workflow with DONE, DONE_WITH_CONCERNS, BLOCKED or NEEDS_CONTEXT.
- **Content:** visual learner, so keep layouts skimmable. Use real data only. Do the research rather than answering from memory.
- **Tooling:** use ruflo when running agent swarms. APINEX (apinex.bond) can route agents, but never send customer, claim or banking data through it.
- **Round 4 state:** it was interrupted while starting the ruflo swarm. No agents were launched. A swarm init or some agent registrations may have gone through, and that's harmless.
