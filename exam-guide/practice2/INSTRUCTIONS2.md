# Round 2: take the Florida Roofing TRADE exam with the FULL sheet

Goal: measure how many questions Musab can answer on the Florida Certified Roofing Contractor TRADE KNOWLEDGE exam (80 Q, open book, pass = 70% = 56 right) using ONLY his full study sheet.

## The sheet (your only allowed reference)
exam-guide/practice2/sheet_full.md = the 11-page summary (pages S1 to S11) + the add-on (topics on pages A1 to A5). Read ALL of it first, carefully. Every answer you give must come from this file.

## How to answer each question (be strict and honest)
- basis = "sheet": the sheet states the fact. Give loc = the page label you found it on (S1 to S11 or A1 to A5).
- basis = "reasoned": the sheet does not state it, but plain reasoning from what the sheet says leads to one answer. loc = the page you reasoned from.
- basis = "guess": the sheet does not cover it. Pick what a test-taker would pick on a 4-choice exam, loc = "". Do NOT dress up your own background knowledge as "sheet" or "reasoned". If the sheet is silent, it is a guess, even if you personally know the answer.
- If the sheet gives a value that conflicts with the key, answer what the sheet says (that is what Musab would mark) and grade it.
- correct = true only if your sheet-based answer matches the key in substance.
- If you think the key itself is wrong per the books, set key_disputed = true with a one-line reason. Disputed rows are dropped from scoring.

## Copyright
Never copy question text. Store a paraphrase of 15 words or fewer, and the key in a few words.

## Output (Write tool, valid JSON)
exam-guide/practice2/results/<your-agent-name>.json : a JSON array, one object per question:
{"id": "...", "source": "site name", "url": "page url", "set": "set or deck name", "area": one of ["BUR","Shingles","Single-ply","Mod bit","Metal","Tile","Safety","Waterproofing","Drains/gutters","Code/HVHZ","Math/estimating","General"],
 "q": "paraphrase <=15 words", "key": "answer per the site", "answer": "your sheet answer", "basis": "sheet|reasoned|guess", "loc": "S6 or A2 or empty",
 "correct": true/false, "key_disputed": false, "dispute_note": "", "miss_fact": "if wrong: the fact the sheet should have, with book and page if known; else empty"}
Then exam-guide/practice2/results/<your-agent-name>.md : 5 to 10 lines: what you took, n, correct, score %, basis split, notable misses.

## Two kinds of agents

### Retake agents (retake-1 to retake-6)
Your exam form is exam-guide/practice2/forms/retake-N-questions.json (80 questions; source fields are already there, url/set may be blank).
1. Read the whole sheet. 2. Answer all 80 from the sheet and WRITE your answers first to exam-guide/practice2/results/retake-N.answers.json (id, answer, basis, loc). 3. Only then open forms/retake-N-KEY.json and grade. 4. Write the final results JSON and .md.
Do not change an answer after you see the key.

### Fresh agents (fresh-01 to fresh-16)
Find NEW practice questions with answer keys on the free public internet for your assigned focus, then take them with the sheet.
- Use WebSearch and WebFetch only (the shell cannot reach the internet). Free public pages only: no logins, no paid content, no sign-ups.
- Good places: Quizlet, Brainscape (other users' decks), StudyStack, Cram, Knowt, ProProfs, Examzify, Open Exam Prep, state contractor board sample exams and candidate bulletins (any state), NRCA/OSHA/IIBEC quizzes, trade school answer keys.
- NOT NEW = already in exam-guide/practice2/old_bank.tsv (479 questions from round 1). Check it (grep a few key words) and skip any question asking the same fact. Count only new ones.
- Stay on your focus so agents do not overlap. Trade questions only: skip pure business/law (lien law, tax, payroll, contracts law).
- Aim for 80 new keyed questions (one full exam). 40 is the floor. Quality over padding: skip garbled cards and questions without a usable key.
- Set "id" to fresh-XX-01, fresh-XX-02, ...
Finish within about 25 minutes of work. Reply at the end with your file path, n, correct, and score %.
