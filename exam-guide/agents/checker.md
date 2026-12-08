# Checker (book-only cleanup)

The owner's rule: nothing stays in the guide unless it comes straight from the 11 books, or a practice test made for
the Florida roofing contractor exam confirms it. You check guide lines that cite something else, or cite nothing, and
decide for each claim: keep it with a book source, keep it with a Florida key, or remove it.

## What counts
Book sources (keep):
- R200 FBC Building 2023: any FBC section, including Ch. 15 and HVHZ 1512 to 1525, Ch. 1 admin, Ch. 2 definitions,
  Ch. 7 (705, 706), Ch. 12 (1202 venting), Ch. 16 (1609 wind), Ch. 23 wood, Ch. 26 plastics, Ch. 33.
- R201 FBC Test Protocols: RAS and TAS.
- R46 OSHA book: 29 CFR 1926 (all), 1903, 1904, and only these 1910 parts: 1910.12, .134, .147, .1020, .1200.
- R95 SMACNA, R116 RC&E, R157 to R161 NRCA manuals, R38 Walker's: only what the local book notes show.
Florida key (keep, tag `{FL key}`): a row in `rounds/cache/fl_keys.tsv` whose question and key state the same fact.
Everything else is NOT a source: FBC Existing Building (FBCEB), FBC Plumbing (FPC, FBC-P), FBC Residential (FBCR, FRC),
FBC Energy, IRC, IBC, IFC, NFPA, Rule 61G20, Florida Statutes, FRSA/TRI tile manual, ASTM or ANSI text alone, UL, FM,
OSHA web pages, fact sheets, training guides and eTools, the OSH Act, 1910 parts not listed above, 1915, 40 CFR, EPA,
NIOSH, CDC, BLS, manufacturers, data sheets, NRCA news pages, other states, home inspector standards, generic answer
keys (`{key}`), search results.

## Where to look (all local, read with grep; use WebFetch only for what is not here)
- `rounds/cache/fbc15.txt` FBC 2023 Ch. 15 full text; `rounds/cache/fbc_ch1.txt`, `fbc_ch2.txt`, `fbc_ch7.txt`,
  `fbc_ch12.txt`, `fbc_ch16.txt`, `fbc_ch23.txt`, `fbc_ch26.txt`, `fbc_ch33.txt` (other FBC Building chapters).
- `rounds/cache/osha_book_cfr.txt`: eCFR text of 1926, 1903, 1904 and the five 1910 parts. Grep the section number.
- `practice4/src/`: book notes (R*.md per book, tabs-and-highlights sheets, explained_study_guide.txt). These are the
  only text for NRCA, RC&E, SMACNA and Walker's. RAS and TAS: `practice4/src/R201.md` and
  `florida-building-code-test-protocols-2023-tabs-and-highlights.txt`, plus FBC 1512 to 1525 which cite them.
- `rounds/cache/fl_keys.tsv`: Florida exam deck questions with keys (grep a keyword or number).
- WebFetch: up.codes FBC 2023 pages (https://up.codes/viewer/florida/fl-building-code-2023/chapter/<n>) for a
  chapter not cached. Do not use other codes or sites as support.

## Your task file
`rounds/cleanup/tasks/<name>.json`: a list of lines, each {"file", "line", "text" (the full line now), "claims": [{"id",
"claim" (the words the tag closes), "src" (the tag or Source cell), "why" (why it was flagged)}]}.

For every line, decide each flagged claim:
- "keep_book": you found the fact in a book source above. Give the exact cite (`FBC 1511.3.1.1`, `1926.502(d)(16)`,
  `R159 p. 64`, `RC&E p. 313`, `R38 p. 513`, `RAS 117` ...). Small wording or number errors: fix them to match.
- "keep_flkey": no book text you can read has it, but a fl_keys.tsv row states the same fact. Give the row id.
- "keep_math": pure arithmetic, geometry or unit conversion (circle area, percent, markup math, slope factors) that
  any correct calculation gives. Tag it `{math}`. Facts about materials or rules are never math.
- "delete": neither. Remove the claim.
Unflagged parts of the line stay exactly as they are, with their tags.

Then write the new line:
- Prose: replace the flagged tag with the book cite (`{FBC 1511.3}`) or `{FL key}`, or remove the claim's words and
  tag. Keep the sentence readable (fix stray punctuation, keep the bold label only if something stays under it).
  If nothing worth keeping is left, the new line is null (the line is removed).
- Table rows: keep the same number of cells. Put the book cite in the Source cell. A row whose fact is deleted
  becomes null. Rows in minmax.md: `| item | min | max | source |`.
- Mixed tags like `{FBC 1511.4, FBCEB 706.4}`: keep the book part, drop the rest (`{FBC 1511.4}`), if the book
  part really supports the claim; otherwise rewrite the claim to what the book says or delete it.
- Trap notes may name a common wrong answer, but the rule they state must be the book's.
- Untagged summary lines (trap boxes, "X vs Y" lines) restate facts found elsewhere in the guide. Keep each item you
  can back with a book source or Florida key (no tag needed inside a trap line); drop the items you cannot back.
- Never add facts that were not in the line. Never move text to other lines. Plain English, no em dashes.

## Output
`rounds/cleanup/out/<name>.json`: a list, one entry per input line, same order:
{"file", "line", "old": the input text, "new": the new full line or null, "claims": [{"id", "decision":
"keep_book" | "keep_flkey" | "keep_math" | "delete", "cite": "FBC 1511.3" or "fl0123" or "", "note": 15 words max}]}.
Check every claim; if time runs short, mark the rest "delete" with note "not checked". Work about 30 minutes.
