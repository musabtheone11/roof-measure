# Run state (builder's notes, for recovery)

- Tools: tools/run_agents.py (headless workers), jobs.py, seen.py, merge.py, fold_facts.py, build.sh, update_bank.py.
- Round 0: section 7 miners (rounds/r0). Round 1 scouts launched in parallel.
- Round 0 flow: r0 miners -> jobs.py verify r0 -> run verifiers -> merge.py r0 -> fold_facts.py rounds/r0/fold_input.json -> corrections_pN.md from conflicts -> editors -> build.sh R0 -> jobs.py init r1 (refresh guide.txt) -> commit.
- Round N flow: scouts -> pick_sources.py rN -> jobs.py takers rN -> run takers (+ miners in parallel) -> jobs.py verify rN -> verifiers -> merge.py rN --pages P -> scores_md.py -> fold -> editors -> build.sh RN -> update_bank.py rN -> init rN+1 -> commit+push.
- Headless runner needs: --strict-mcp-config (set). npx/pip need NO_PROXY= no_proxy= npm_config_noproxy=.
- R1 done (commit 346d07c): 77.9% as graded in-scope, 139 pages. R2 started: 52 takers + 12 miners (second pass on misses_r1.md).
- Off-scope labels audited 100% from r2 (jobs.py verify). Picker excludes non-roofing GC and business decks.
- Verify in two batches: `jobs.py verify rN --only facts --tag vfact` (after miners) and `--only results --tag vfix` (after takers).
- Fold order: fold_input_miners.json then fold_input_fixes.json (split from fold_input.json by origin), corrections.py, editors, build.

## Book-only policy (owner, during round 2)
- Rule: nothing goes in unless it comes straight from the 11 books, or a practice test made for the Florida roofing
  contractor exam confirms it (`{FL key}`: Tim Pulice FL pack, J Williams pack, OEP fl-roofing-contractor).
- tools/source_policy.py classifies sources; tools/audit_sources.py writes rounds/audit.json;
  tools/cleanup.py tasks/apply runs the checker agents (agents/checker.md) and logs rounds/cleanup/removed.md.
- Gates: jobs.py verify only sends book or FL-key fixes; merge.py drops non-book fold facts
  (rounds/rN/fold_dropped_nonbook.json); fold_facts.py skips non-book sources; practice_facts.py keeps only
  Florida-deck rows.
- Book text cache (local, gitignored): rounds/cache/fbc15.txt, fbc_ch*.txt (up.codes FBC 2023),
  osha_book_cfr.txt (eCFR 1926, 1903, 1904, 1910.12/.134/.147/.1020/.1200), fl_keys.tsv (tools/fl_keys.py).
  Rebuild with the curl commands in the session log if missing. RAS/TAS text is paywalled on up.codes: use
  practice4/src notes and FBC 1512 to 1525.
- R3 done (commit after b53634c): 68.8% in-scope as graded, 144 pages. R4 launched (16 takers, 13 miners); r5 scouts
  launched early. IMPORTANT: re-run `python3 tools/jobs.py init r5` after the R4 build so rounds/r5/guide.txt is R4.
- pick_sources.py now drops aircraft/HVAC/plumbing/inspection/GC/remodel/tiling sources; r4 list hand-trimmed to 16.
- practice_facts.py INCLUDE_ROUNDS=True: round misses (A/B) from Florida decks become practice rows.
- Bank round labels r1..r3 mix the earlier project's rounds with this repo's (dedupe ignores labels).
