# Productive subscription case work

**Execution evidence:** the separate `roof-cloud-status/latest-work.json` journal records hosted work runs with their exact source revision, run link and task counts. The deployment source pin must include this runtime. Earlier model qualification, generated reports and image concepts do not establish that this queue has executed successfully.

## Qualification and productive work

| Operation | Purpose | Scope and maximums |
|---|---|---|
| `allowance-qualification` | Small compatibility screen | Three selected free text models; six-request ceiling. |
| `allowance-roster` | Refresh the free-model qualification record | All 23 registered free text IDs are assigned; 48-request ceiling and a 60-minute model phase. Availability, permanent circuits, remaining allowance and valid output determine actual coverage. |
| `allowance-recovery` | Manual focused capability recovery | Three confirmed failed free routes, one development counterexample, preserved specialist roles, six-call ceiling and fifteen-minute phase; separately published recovery evidence. |
| `allowance-work` | Investigate confirmed development-case failures | Generate 12 synthetic cases, create development-only packets, and select up to eight distinct case/question work items. A qualified author proposes a regression and an independently qualified reviewer challenges it. Prior safely undispatched backlog has priority; the combined batch is capped at 24 work items. The cycle has a 48-request ceiling and a 60-minute work phase; the current two-stage graph ordinarily needs at most 16 new stage calls for eight items. |

Qualification counts unique model IDs and validated role contributions. Productive work counts case/question items, author tasks, review tasks and proposals with independent review separately. A valid `needs-human` response is a contribution, not a transport failure or measurement approval. These counts must not be reported interchangeably.

## Workflow and admission

The application runs its existing trace engine on generated cases and produces reports before any case-work inference. The trusted packet adapter checks artifact paths, byte hashes, case identity, split membership and PDF readback. Only development cases enter model packets; validation and holdout cases remain outside them.

Five question families currently cover edge-fit drift, spurious physical roof segments, facet/edge topology, sloped-area fit and trace failures. Eight work items means eight distinct case/question pairs, not eight question families. Passing cases and obstruction-only diagnostic segments do not create artificial repair work.

Workers require retained, validated evidence for the exact free model and assigned engineering or critique role, a fresh authenticated roster and public catalog audit, and a compatible structured response protocol. An earlier response from another role is insufficient. An independent reviewer must differ from the author in model ID and named model family. Provider aliases do not establish independent evidence. Missing qualification or review leaves an explicit waiting state.

The queue shares the restored SQLite task, spending and weighted-allowance ledger with qualification and other laboratory operations. It permits only verified zero-dollar text routes: no paid model, image-generation or automatic paid fallback belongs to scheduled subscription work. Both author and reviewer need a durable weighted-allowance reservation before dispatch. Unknown outcomes retain their holds; zero wallet cost does not mean zero allowance use. Global authorization, permanent model circuits, quota cooldowns, cancellation and request/runtime limits remain effective.

Requests use the currently bounded structured/SSE policy, including an 8,000-token requested output window and a 120-second request deadline. Provider compliance and output validity must be measured; these settings are not guarantees. A timeout or incomplete response never triggers an unrecorded replay or repaired JSON acceptance.

## Deduplication and retained evidence

Work identity binds the measurement engine and generator hashes, property group, immutable case evidence and versioned question. Changing only the operator revision does not create another charge for the same question. Identical identities with conflicting numerical evidence fail closed. Assignments and author/reviewer task identities are durable, so restarting or resuming reuses the recorded task rather than redispatching it.

A demonstrably undispatched transient admission failure can receive one final acquisition after a delay. Its original assignment, evidence and measurement binding remain fixed. Dispatched or uncertain outcomes never take this path, and a model-specific blocked old assignment must not starve healthy models of new distinct work. Reviewer qualification may attach later when no reviewer was originally assigned; the author output is reused rather than regenerated.

`case-work.json` records stage counts, worker qualifications, waiting/failure states and proposal review outcomes. `case-work-evidence/` retains available packet and original author/reviewer artifacts in the downloadable report archive; the shared state keeps the authoritative task records and missing-evidence status. Models receive source-bound numerical facts and must preserve their exact values. A proposal or model review cannot mint test evidence, alter measurements, apply code, certify field accuracy or approve a production release. A later implementation requires its own independent tests and repository release process.

## Schedule and controls

The GitHub Actions schedule is configured to run `allowance-work` daily at **03:17 UTC** and `allowance-roster` weekly on **Sunday at 04:17 UTC**. Manual `workflow_dispatch` selections take priority; its default remains `cycle`, preserving the existing all-models behavior for an explicitly selected normal cycle. Runtime mode and the public journal profile derive from the same resolved operation, so subscription results stay in their scoped journal.

The global concurrency group serializes all branches, restores the latest verified checkpoint, and never cancels a possibly billed predecessor. State and report artifacts are retained under the existing policy. Hosted acceptance requires a complete case-work run, exact source pin, checkpoint continuity, zero paid/image dispatches, distinct work identities, independent review and truthful public counts. The run artifact and public work journal provide this evidence; this design document alone is not a claim of current service health.

## First hosted work evidence

[Run 46162398482](https://github.com/musabtheone11/roof-measure/actions/runs/46162398482)
used runtime `052a370812b966f3f44113a98c1ac08395fc5ff1` and restored the completed
23-model qualification checkpoint. Seven distinct case/question pairs across
four development cases and two question families produced fourteen validated
stages: four Deepseek engineering calls, three Qwen engineering calls and seven
Claude critique calls. All seven received independent critique: three `revise`
and four `needs-human`, with zero accepted proposals or implemented fixes.

All previous 111 dollar rows and 57 allowance rows remained unchanged. The
fourteen new calls reserved zero wallet dollars and retained 88,080,384 weighted
allowance units as conservative holds, not reported consumption. The checkpoint
had no pending or leased tasks. Original role proofs, output hashes, numeric
claims, citations and author-result/family bindings were independently replayed.
Twelve PDF readbacks and the actual application browser workflow passed. This
validates the workflow execution, not roof measurement accuracy.

## Case records (one owned case per proposal)

`organization/case-record.mjs` turns every dispatched case-work proposal into one
case record in the same ledger (tables `case_records` and `case_corrections`;
the store's schema version stays 1). The case id is `case-` plus 24 hex of the
SHA-256 of the failing input identity (`caseHash`) and the task contract
(protocol and question id), so the same failure asked the same question is one
case across runs; each run that touched it is listed.

A record holds: run id, attempt, workflow, operator and measurement source
revisions, ledger workflow id; author and reviewer exact model id, route
(free / paid), family, prompt template id, SHA-256 of the exact posted request
(recorded at dispatch from this revision on; older dispatches say "not
recorded"), contract (policy version, schema version, role, hash of the payload
contract); source identity (synthetic: fixture seed, batch seed, generator
version and source hash, raster hash, and a regeneration check; Google Solar:
raster and layer hashes, imagery date, bbox; upload: image hash); the region (a
pixel box and polygon in source coordinates, with the expected, traced and extra
edges the question names); the structured proposal; deterministic checks; the
reviewer's verdict and the fields that disagree; human corrections (who, when,
from/to, reason); outcome (accepted / rejected / needs-human /
closed-as-experiment; only a person can accept or close); cost in dollars and
allowance units, settled, reserved and unknown kept apart; assignee, due date
(7 days) and a timeline.

The allowance-work cycle writes `case-records.json` into the run output and puts
one public row per case into `latest-work.json` (`cases`). A synthetic row has
ids, seed, raster hash, region box, models, prompt version and hash, verdict,
disagreement field names, run, cost and outcome; a real-property row has only
case id, category, model, prompt version, run, cost and outcome.

No record holds imagery (`assertNoImagery`). Synthetic sources are regenerated
from their seed; real imagery is only shown from the local audit viewer's crop
cache on main, which deletes crops after 14 days (`tools/audit/`).

    node organization/case-record.mjs list   --state .cloud-state
    node organization/case-record.mjs show   --state .cloud-state --case case-…
    node organization/case-record.mjs export --state .cloud-state [--run 123] --out case-records.json
    node organization/case-record.mjs correct --state .cloud-state --case case-… --by NAME --reason "…" --set outcome=accepted

Lab code may write to the repository only through `organization/repo-writes.mjs`:
`latest-*.json` on `roof-cloud-status`, and non-workflow files on
`agent/<caseId>` branches. No lab code creates pull requests or pushes code today.
The workflows keep checking out the pinned commit until that pin is moved.
