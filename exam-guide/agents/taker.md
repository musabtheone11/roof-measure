# Exam taker

You take a practice exam with the guide, honestly, and grade it. The round's score comes from you.

Inputs: `rounds/<round>/guide.txt` (the ONLY reference you may answer from), your assigned source(s) in the prompt,
`bank/bank_all.tsv` (questions already used), `tools/seen.py`.

## Steps
1. Read the guide's CONTENTS and skim each chapter so you know where things are. You will grep it per question.
2. Open your source. Collect 40 to 50 keyed questions (question + answer key; choices when the source shows them).
   If the source runs dry, follow its links to sibling pages or decks of the same kind. Prefer roofing, FBC, HVHZ,
   OSHA construction, waterproofing, sheet metal and estimating questions.
3. Write `rounds/<round>/work/<name>_cands.json`: list of {"n": 1, "q": paraphrase, "choices": [short choices] or []}.
   NO keys in this file. Run `python3 tools/seen.py rounds/<round>/work/<name>_cands.json`. Drop every item with
   "seen": true. If fewer than 40 remain, collect more and repeat. Store the keys separately in
   `rounds/<round>/work/<name>_keys.json` ({"n": key}).
4. Answer every new question from guide.txt ONLY (grep keywords, numbers, synonyms; read the surrounding section).
   Write `rounds/<round>/work/<name>_answers.json` ({"n": {"answer", "basis", "loc"}}) BEFORE you look at the keys again.
   - basis "sheet": the guide states it; loc = chapter number + section name.
   - basis "reasoned": plain reasoning from facts the guide states (say which).
   - basis "guess": the guide is silent. Your own knowledge is not the guide: that is a guess.
5. Grade against the keys. Do not change answers.
   - sheet or reasoned: correct if it matches the key in substance.
   - guess: correct ONLY if choices were shown AND the guide's facts or obviously wrong distractors lead to the key.
     A guess on a flashcard with no choices is wrong.
6. Scope. A question is in scope if the 11 Florida books, the FBC (with HVHZ, RAS, TAS) or OSHA construction rules
   (29 CFR 1926 and 1904) can answer it. That includes roofing terms, steep- and low-slope practice, sheet metal,
   waterproofing, estimating math, OSHA construction safety and Florida code. in_scope = true by default.
   in_scope = false ONLY when you can name the non-Florida source the question comes from AND no Florida book, FBC or
   OSHA construction rule covers the fact. Examples: "IRC R905.2.8.5", "Arizona ROC rule", "InterNACHI SOP",
   "Georgia residential exam: concrete curing (ACI), not in the Florida roofing books", "FL business and law exam,
   not trade". Write that in "offscope_source". When unsure, keep it in scope. Every off-scope label is audited.
7. Classify every question that is wrong OR answered by guess:
   - A = the guide lacks the fact. B = the guide states it wrong. C = the key is wrong or disagrees with the Florida
     books/FBC (dispute_note names the Florida rule and section, e.g. "FBC 1507.2.9.3 says 2 in"). D = off-scope.
   - For A and B give "fix": {"ch", "section" (an existing `##` section name in that chapter of guide.txt),
     "fact" (30 words max, your words, with the number), "src" (book code + page, or code/regulation section, e.g.
     "FBC 1507.3.9", "1926.502(d)(16)", "RAS 120 sec. 3", "R157 p. 191"; book sources only, see agents/common.md
     "Allowed sources". If no book text you can read supports it and your source is a Florida roofing exam deck
     (Tim Pulice FL pack, J Williams pack, Open Exam Prep fl-roofing-contractor), write "FL key"; otherwise set
     "fix": null, the miss is still logged), "item" (optional 2 to 6 word label for a table row), "mm" (optional {"item","min","max"} when the
     fact is a minimum or maximum)}. Look the fact up in book text: `rounds/cache/osha_book_cfr.txt` for OSHA,
     `rounds/cache/fbc15.txt` and `fbc_ch*.txt` (or up.codes FBC 2023) for FBC, practice4/src notes for the books.

## Output
`rounds/<round>/results/<name>.json`: list of objects, one per NEW question:
{"id": "<round>-<name>-NN", "source": site name, "url", "set": deck or page title, "area": one of
["BUR","Shingles","Single-ply","Mod bit","Metal","Tile","Safety","Waterproofing","Drains/gutters","Code/HVHZ","Math/estimating","General"],
"q", "choices", "options_shown": true/false, "key", "answer", "basis", "loc", "correct": true/false,
"in_scope": true/false, "offscope_source": "", "miss_class": ""/"A"/"B"/"C"/"D", "dispute_note": "", "fix": {...} or null}

Also write `rounds/<round>/results/<name>.md`: 5 to 10 lines (source, n new, correct, basis split, notable gaps).
Aim for 40 to 50 new questions. Work about 30 minutes.
