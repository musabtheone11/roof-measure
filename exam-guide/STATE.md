# Run state (builder's notes, for recovery)

- Tools: tools/run_agents.py (headless workers), jobs.py, seen.py, merge.py, fold_facts.py, build.sh, update_bank.py.
- Round 0: section 7 miners (rounds/r0). Round 1 scouts launched in parallel.
- Round 0 flow: r0 miners -> jobs.py verify r0 -> run verifiers -> merge.py r0 -> fold_facts.py rounds/r0/fold_input.json -> corrections_pN.md from conflicts -> editors -> build.sh R0 -> jobs.py init r1 (refresh guide.txt) -> commit.
- Round N flow: scouts -> pick_sources.py rN -> jobs.py takers rN -> run takers (+ miners in parallel) -> jobs.py verify rN -> verifiers -> merge.py rN --pages P -> scores_md.py -> fold -> editors -> build.sh RN -> update_bank.py rN -> init rN+1 -> commit+push.
- Headless runner needs: --strict-mcp-config (set). npx/pip need NO_PROXY= no_proxy= npm_config_noproxy=.
