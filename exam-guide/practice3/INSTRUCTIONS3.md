# Round 3: take the Florida Roofing TRADE exam with the NEW 85-page guide

Goal: measure how many questions Musab can answer on the Florida Certified Roofing Contractor TRADE KNOWLEDGE exam (80 Q, open book, pass = 70% = 56 right) using ONLY his new guide.

## The guide (your only allowed reference)
exam-guide/practice3/guide.txt = the full guide as plain text (about 2,800 lines, 16 chapters by roof type). Each chapter has: Minimums and maximums, rule sections, HVHZ / TRAP / OSHA notes, and Practice-test questions. Read it, then search it (grep) for every question. Every answer must come from this file.

## How to answer each question (strict and honest)
- basis = "sheet": the guide states the fact. loc = chapter number + section heading where you found it (for example "2 Valleys" or "14 Min/max").
- basis = "reasoned": the guide does not state it, but plain reasoning from what it says gives one answer. loc = where you reasoned from.
- basis = "guess": the guide does not cover it. Pick what a test-taker would pick on a 4-choice exam, loc = "". Your own background knowledge is NOT the guide: if the guide is silent, it is a guess, even if you know the answer.
- If the guide gives a value that conflicts with the key, answer what the guide says and grade it.
- correct = true only if your guide-based answer matches the key in substance.
- If the key itself is wrong per the Florida books, set key_disputed = true with a one-line reason.

## Copyright
Never copy question text. Store a paraphrase of 15 words or fewer, and the key in a few words.

## Output (Write tool, valid JSON)
exam-guide/practice3/results/<agent-name>.json : JSON array, one object per question:
{"id": "...", "source": "site", "url": "page url", "set": "deck or set", "area": one of ["BUR","Shingles","Single-ply","Mod bit","Metal","Tile","Safety","Waterproofing","Drains/gutters","Code/HVHZ","Math/estimating","General"],
 "q": "paraphrase <=15 words", "key": "answer per the site", "answer": "your guide answer", "basis": "sheet|reasoned|guess", "loc": "chapter + section or empty",
 "correct": true/false, "key_disputed": false, "dispute_note": "", "miss_fact": "if wrong or guessed: the fact the guide should add, with book and page if known; else empty"}
Then exam-guide/practice3/results/<agent-name>.md : 5 to 10 lines: what you took, n, correct, score %, basis split, notable misses.

## Fresh agents (fresh3-01 to fresh3-18)
Find NEW keyed practice questions on the free public web for your assigned focus, then take them with the guide.
- NOT NEW = already in exam-guide/practice3/bank_all.tsv (1,587 questions from rounds 1 and 2). grep a few key words; skip any question asking the same fact.
- Web searches are shared and limited across all agents: use **at most 8 WebSearch calls**. Prefer WebFetch on pages you already know.
- exam-guide/practice3/known_sources.md lists every page round 2 used, with how many questions were taken. Many decks have far more cards than were used: fetch those pages and take the cards that are NOT in bank_all.tsv. Then look for a few new sources.
- Free public pages only: no logins, no paid content. Quizlet and Docsity refuse fetches; skip them.
- Trade questions only: skip pure business or law (lien law, tax, payroll, contract law).
- Aim for 80 new keyed questions; 40 is the floor. Skip garbled cards and cards without a usable key.
- ids: fresh3-XX-01, fresh3-XX-02, ...

## Check agents (check-1, check-2)
Your form is exam-guide/practice3/forms/check-N-questions.json (80 questions the old sheet missed; they should now be in the guide). Answer all 80 from the guide and WRITE exam-guide/practice3/results/check-N.answers.json first (id, answer, basis, loc). Only then open forms/check-N-KEY.json and grade. Do not change answers after seeing the key. This tests whether the guide's facts are easy to find.

Finish within about 25 minutes of work. Reply at the end with your file path, n, correct, score %, and basis split.
