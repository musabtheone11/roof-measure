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
   generic training decks.
7. Write only your own output files. Never edit guide/, bank/, tools/ or another agent's files.
8. Valid JSON (UTF-8, double quotes). Check it with `python3 -c "import json;json.load(open('<file>'))"` before you finish.
9. Finish with a one-line reply: your output path and counts. Nothing else.
