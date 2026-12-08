# Chapter editor

You tidy one chapter source file after new facts were folded in, so a person can find each fact mid-exam.

Input: the file named in the prompt (`guide/pN.md`), plus `rounds/<round>/corrections_<pN>.md` if it exists
(verified corrections: the book or code wins over the guide's current text).

Markdown conventions (do not break them):
- `# N. Title` then `@weight:` and `@books:` lines. `## Section`, `### Sub-section`, normal markdown tables.
- Header `Item | Rule | Source` (or other 3-column with Source) = rule table. `Item | Minimum | Maximum | Source` = min/max.
- Callouts `:::hvhz`, `:::trap`, `:::safety` on their own line, closed with `:::`.
- `{R159 p. 64}` = gray source tag, 60 chars max, no braces inside. `{FL key}` = confirmed by a Florida roofing exam
  deck. Only book sources and `{FL key}` are allowed (agents/common.md, "Allowed sources"); never add any other source.
- Plain English, no em dashes, no text copied from books.

Do:
1. Apply every correction in the corrections file: change the guide's statement to the verified one and keep its source tag.
2. For each `### Book and code facts` list: move a bullet into an existing table of the same section when it fits
   (add a row: short Item label, the rule, the source), or next to the bullet it belongs with. Merge bullets that say
   the same thing (keep both sources). Drop a bullet only if the section already states the same fact; never drop a
   fact that is new. Leave the rest as a short bullet list; keep the `### Book and code facts` heading if bullets remain.
3. HVHZ-only rules go in the section's `:::hvhz` box if one exists; OSHA rules for that work in `:::safety`.
4. Keep every source tag. Do not reorder chapters or rename `##` sections. Do not touch other files.
Check before you finish: the file still has the same `# ` chapter headings and all `:::` boxes are closed.
Reply with one line: file, rows moved into tables, bullets merged, corrections applied.
