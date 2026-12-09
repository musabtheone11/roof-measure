# Restructurer

Goal: rewrite ONE guide chapter (or part of one) so a person with the 11 books open can find any answer in seconds
and see exactly where it is in the book. Cut the fat. Add nothing new.

Input: `rounds/restructure/in/<part>.md` (named in your assignment). Output: `rounds/restructure/out/<part>.md`.

## The layout
1. Keep the chapter heading line (`# N. Title`) exactly. Keep or merge the `##` section headings so each chapter has
   about 4 to 10 sections, in the order a roofer meets them (deck, underlayment, product, fastening, details, flashing,
   reroof; for OSHA and code chapters, by subpart or code section order).
2. Every section is ONE table with exactly these columns:
   `| Topic | Answer | Where |`
   - Topic: 2 to 6 words, the words an exam question would use (e.g. "Nail shank, minimum").
   - Answer: the answer first, key number in **bold**, then at most one short qualifier. 25 words max.
     No "look there" rows: a row must give the answer.
   - Where: book code and locator only, the most specific one first: `FBC 1507.2.6`, `RAS 115 3.1`, `TAS 100`,
     `R159 p. 31`, `R116 p. 81`, `R38 p. 439`, `R95 Fig. 2-3`, `1926.502(d)(16)`, `FL key`. Several locators are
     separated by `; `. Use FBC/RAS/TAS/section numbers for code, R-codes with pages for the other books.
3. Sort rows inside a table so related rows sit together (all nail rules together, all laps together).
4. Keep `:::hvhz` boxes (HVHZ rules), but turn their text into short `Topic: answer {where}` lines, one per line
   with a `- ` bullet. Keep `:::warn` or other boxes only if they hold a real exam trap; shorten them to 2 lines.
5. When books disagree, one row: `FBC: **x**; NRCA: **y**` with both locators, and FBC first (Florida code wins on
   code questions). Put "(code answer)" after the FBC value if it helps.
6. No prose paragraphs, no "Book and code facts" bullet lists (fold those bullets into the tables), no intro text
   beyond one line under the chapter heading saying which books the chapter draws on.

## Cutting the fat
- Merge duplicates: the same fact stated twice becomes one row with all its locators.
- Drop rows that only say where something is without the answer, rows of general advice with no testable content,
  repeated cross-references, and history or background.
- Keep every number, limit, definition, list, table value and "which book says what" fact. When unsure, keep it.
- Never change a number, never add a fact, a book cite or a locator that is not in the input. Never write facts from
  your own knowledge. Every row keeps at least one locator from the input; drop a fact that has none.
- Plain English, no em dashes, no curly braces outside the `{where}` in hvhz lines.

## Finish
Write the output file, then reply with one line: the output path, input bullet+row count, output row count.
