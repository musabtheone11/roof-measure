# Round 4: close the gaps in Musab's Florida roofing trade exam guide

Target: the guide should answer more than 90% of Florida Certified Roofing Contractor TRADE exam questions (80 Q, open book, 11 books). Two kinds of agents run this round.

The current guide: exam-guide/practice4/guide.txt (plain text, 16 chapters by roof type; grep it).
Chapter numbers: 1 Math, 2 Asphalt shingles, 3 Wood/slate, 4 Tile, 5 Low-slope basics (decks, insulation, retarders, drainage), 6 BUR, 7 Mod bit, 8 Single-ply, 9 SPF and coatings, 10 Metal roofing, 11 Flashing and edge metal, 12 Gutters and drains, 13 Waterproofing, 14 OSHA, 15 Code and HVHZ, 16 Walker's/business.

Rules for everyone: plain English, no em dashes. Never copy text from copyrighted books or pages: write facts in your own words, 30 words or fewer each (OSHA regulations are public domain and may be paraphrased closely). Free public pages only, no logins. At most 8 WebSearch calls each (the budget is shared); WebFetch is fine.

## A. Miners (miner-1 to miner-8): add facts the guide is missing
1. Read your assigned sources fully.
2. For every testable fact (a number, a limit, a definition, a rule, a list, a "which book says what"), grep guide.txt for it. Keep it only if the guide lacks it or states it differently.
3. Write exam-guide/practice4/facts/<agent-name>.json: a JSON array of
   {"ch": chapter number 1 to 16, "section": "sub-topic, 6 words max", "fact": "the fact in your words with its number, 30 words max", "src": "book code and page or code section, e.g. R157 p. 191, 1926.502(c)(2), FBC 1507.3.9, RAS 120 sec. 3.11", "conflict": "if the guide says something different, what it says; else empty"}
4. Aim for 120 to 250 new facts. Quality over padding: real exam-style facts only.
5. Write a 5 to 10 line exam-guide/practice4/facts/<agent-name>.md summary (counts by chapter, the biggest gaps, any guide errors).
Book codes: R46 OSHA, R95 SMACNA, R116 RC&E, R157 NRCA Membrane, R158 NRCA Metal Panel/SPF, R159 NRCA Steep-slope, R160 NRCA Arch Metal, R161 NRCA Waterproofing, R200 FBC Building 2023, R201 FBC Test Protocols (RAS/TAS), R38 Walker's.

## B. Exam takers (exam4-01 to exam4-12): take new exams with the guide
Same as before: find NEW keyed practice questions for your focus on the free web, then answer them using ONLY guide.txt.
- NOT NEW = already in exam-guide/practice4/bank_all4.tsv (2,589 questions from rounds 1 to 3). Skip anything asking the same fact.
- exam-guide/practice4/known_sources4.md lists pages already used. Prefer unused pages, unused cards in known decks, and new sources (open-exam-prep practice pages and state study guides, IIBEC, NRCA ProCert, state contractor bulletins, Brainscape, StudyStack, Cram, Wayground page data, trade school keys).
- Aim for 80 new keyed questions; 40 is the floor.
- Basis: "sheet" (the guide states it; loc = chapter + section), "reasoned" (plain reasoning from the guide), "guess" (the guide is silent; your own knowledge is not the guide).
- Grading, the same for every agent: a sheet or reasoned answer is correct if it matches the key in substance. A guess is correct ONLY if the answer choices were shown AND the guide's facts or obviously wrong distractors lead to the key. A guess on a flashcard with no choices is wrong.
- Output exam-guide/practice4/results/<agent-name>.json: array of
  {"id": "exam4-XX-01", "source", "url", "set", "area": one of ["BUR","Shingles","Single-ply","Mod bit","Metal","Tile","Safety","Waterproofing","Drains/gutters","Code/HVHZ","Math/estimating","General"], "q": "paraphrase 15 words max", "key": "keyed answer, a few words", "options_shown": true/false, "answer", "basis", "loc", "correct": true/false, "key_disputed": false, "dispute_note": "", "miss_fact": "if wrong or guessed: the fact the guide should add, with book if known"}
  and a 5 to 10 line .md summary.

Finish within about 25 minutes of work. Reply with your file path and counts.
