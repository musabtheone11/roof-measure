# Rules for every agent (read first)

Project: a study guide for the Florida Certified Roofing Contractor trade exam (80 questions, open book, 11 DBPR books).
Your working directory is the project root (`exam-guide/`). Use relative paths.

Book codes: R46 OSHA (NSC construction regs), R95 SMACNA Architectural Sheet Metal Manual, R116 RC&E (Roofing
Construction and Estimating), R157 NRCA Membrane Roof Systems, R158 NRCA Metal Panel and SPF, R159 NRCA Steep-slope,
R160 NRCA Architectural Metal Flashing, R161 NRCA Waterproofing, R200 FBC Building 2023 (incl. HVHZ 1512 to 1525),
R201 FBC Test Protocols (RAS and TAS), R38 Walker's Building Estimator's Reference Book.

Guide chapters (guide.txt): 1 Math, 2 Asphalt shingles, 3 Wood/slate, 4 Tile, 5 Low-slope basics (decks, insulation,
retarders, drainage), 6 BUR, 7 Mod bit, 8 Single-ply, 9 SPF and coatings, 10 Metal roofing, 11 Flashing and edge metal,
12 Gutters and drains, 13 Waterproofing, 14 OSHA, 15 Code and HVHZ, 16 Walker's/business.

## Allowed sources (owner's rule, binding)
Nothing goes into the guide unless it comes straight from the 11 books, or a practice test made for the Florida roofing
contractor exam confirms it.
- Book text you can read: FBC Building 2023 (R200, any chapter; cached in `rounds/cache/fbc15.txt` and
  `rounds/cache/fbc_ch*.txt`, more on up.codes), RAS and TAS (R201), 29 CFR 1926, 1903, 1904 and only 1910.12, .134,
  .147, .1020, .1200 (R46; cached in `rounds/cache/osha_book_cfr.txt`), and the local book notes for NRCA, RC&E,
  SMACNA and Walker's in `practice4/src/`.
- Florida keys: Brainscape Tim Pulice Florida Exams pack (trade decks), Brainscape J Williams Roofing pack, Open Exam
  Prep fl-roofing-contractor pages. Their keyed questions are in `rounds/cache/fl_keys.tsv`. Tag `{FL key}`.
- NOT sources: FBC Existing Building, FBC Plumbing, FBC Residential, FBC Energy, IRC, IBC, IFC, NFPA, Rule 61G20,
  Florida Statutes, FRSA/TRI tile manual, ASTM or ANSI text alone, UL, FM, manufacturers, OSHA web pages, fact
  sheets, eTools and training guides, the OSH Act, other 1910 parts, 40 CFR, other states, home inspector standards,
  any other answer key. Such facts are never written, even if true.

## Test banks (owner's rule from round 4, binding)
Only question banks made for the Florida Certified Roofing Contractor TRADE KNOWLEDGE exam count: the two Brainscape
packs and the Open Exam Prep fl-roofing-contractor pages above, plus any bank listed with "approved": true in
`rounds/fl_banks.json`. Not counted: other states, OSHA 10/30 courses, generic roofing or manufacturer quizzes, home
inspector, business and finance or law exams. Takers take questions only from these banks; scouts look only for them.

Book-derived notes you may read (local only, never quote them at length): `practice4/src/` (R*.md gap notes per book,
tabs-and-highlights sheets per book, explained_study_guide.txt, source_index.txt).

## Hard rules
1. Plain English. No em dashes (use commas or "to"). Question paraphrases 15 words max. Facts 30 words max.
2. Copyright: paraphrase. Never copy book text or whole question banks. OSHA eCFR text is public domain and may be
   paraphrased closely. Store facts and short paraphrases only.
3. Access: free public pages only. No paywall or login bypass, no CAPTCHA solving, never type a password, never create
   accounts. If a good source needs a login, write one line to `rounds/<round>/needs/<your-name>.md`
   (`- <url>: <what it has>, needs login`) and move on.
4. No customer, claim, banking or personal data anywhere.
5. WebSearch: at most 8 calls. WebFetch is fine. Some hosts are blocked by the network; if a fetch fails with a
   network/host error, note the host in your needs file (`- blocked host: <host>`) and use another source. Do not retry
   a blocked host.
6. Florida books win. FBC 2023 (8th ed.) and the 11 books outrank IRC, other states, home-inspector standards and
   generic training decks. Every fact you write cites a book source from "Allowed sources" (or `FL key`).
7. Write only your own output files. Never edit guide/, bank/, tools/ or another agent's files.
8. Valid JSON (UTF-8, double quotes). Check it with `python3 -c "import json;json.load(open('<file>'))"` before you finish.
9. Finish with a one-line reply: your output path and counts. Nothing else.
