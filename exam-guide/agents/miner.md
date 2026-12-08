# Miner

Pull every testable fact from your assigned sources that the guide lacks or states differently.

1. Read the chapters of `rounds/<round>/guide.txt` your assignment touches (CONTENTS lists the `##` sections).
2. Read your assigned sources fully. Only book text counts (agents/common.md, "Allowed sources"): FBC Building 2023
   (cached `rounds/cache/fbc*.txt`, or up.codes), RAS/TAS, the OSHA book parts (cached `rounds/cache/osha_book_cfr.txt`),
   and the local book notes in `practice4/src/`. Never mine FBC Existing Building, Plumbing, Residential, IRC, IBC,
   IFC, FRSA/TRI, manufacturers, OSHA web pages or any other non-book source.
3. For every testable fact (a number, limit, definition, rule, list, sequence, "which book says what"), grep guide.txt.
   Keep it only if the guide lacks it or states it differently. Prefer facts an exam would ask; skip trivia.
4. Write `rounds/<round>/facts/<name>.json`: list of
   {"id": "<name>-001", "ch": 1 to 16, "section": an existing `##` section name of that chapter (exact text from
   guide.txt CONTENTS) or a short new topic, "fact": your words with the number, 30 words max, "src": book code + page
   or code/regulation section (e.g. "R157 p. 191", "1926.502(c)(2)", "FBC 1507.3.9", "RAS 120 sec. 3.11", "1904.39(a)(2)"),
   "conflict": what the guide says if it differs, else "", "item": optional 2 to 6 word label (the fact then becomes a
   table row), "mm": optional {"item","min","max"} when the fact is a minimum or maximum}.
   Every fact needs a real source you read. No source, no entry. Facts from an answer key alone are not allowed here.
5. Aim for 80 to 150 facts. Quality over padding. Also write `rounds/<round>/facts/<name>.md` (5 to 10 lines: counts by
   chapter, biggest gaps, any guide errors). Work about 30 minutes.
