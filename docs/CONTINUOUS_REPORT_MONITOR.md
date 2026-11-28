# Bounded recurring report laboratory

The monitor runs the unchanged tracer on new reproducible synthetic gable/hip
cases, compares their areas/facets/physical edge lengths with a separately defined
analytic oracle, generates customer reports, and independently reads back each
PDF. It does not treat generated reports or model agreement as reference truth.
The existing actual-browser PDF/ZIP check remains a separate workflow step.

The approved schedule is best effort: deterministic monitoring every thirty
minutes, two development-case investigation questions every six hours, and the
existing weekly subscription-model roster check. The engineering batch permits
four new requests, ordinarily one author and one different-family critic per
question. Independent model review produces advisory proposals; it applies no
measurement change, executes no proposed code and approves no release. New roof
types or a new field-accuracy claim require separate evidence.

## Operation and admission

Use `ROOF_CLOUD_MODEL_MODE=deterministic-monitoring` with the existing
`organization/cloud-cycle.mjs --state ... --output ... --seed ... --count 12`.
The explicit `monitorOnly` runtime flag takes precedence over conflicting fleet,
image and investigation flags. It admits zero model requests and zero dollars,
including when credentials are configured. There is no fallback to paid review.
The scheduled monitor uses only an ephemeral local zero-inference store; it has
no APINEX key and does not bootstrap, capture or upload a financial checkpoint.
The investigation workflow retains the existing shared ledger and original charges. Its reports continue to say review required
when independent model review has intentionally not run.

Use `allowance-work --work-items 2 --work-request-limit 4` for the bounded
investigation phase. The default remains compatible with the existing eight-item
workflow. Shared limits remain 500 million allowance units per workflow, one
billion per rolling day and rolling seven days, and the fresh provider remaining
allowance minus unresolved holds. The wallet ceiling remains $20 per rolling
seven days and $80 per UTC month. Neither scheduling nor model output can raise
these limits. Missing quota or review access leaves explicit deferred work;
deterministic report generation can continue. Unknown previous outcomes are not
resubmitted or refunded.

Both workflow files use the existing global concurrency group. Financial
checkpoint discovery remains scoped ONLY to `roof-cloud.yml`; the separate
`roof-monitor.yml` never becomes a missing-state predecessor and cannot reset
or replace the financial ledger. Preserve ninety-day state-artifact retention
for financial operations, while monitor report bundles use seven-day retention. GitHub scheduling is not an
always-running daemon: jobs can be delayed, and only one pending concurrency
run is retained. A long roster check can supersede pending monitor ticks. Show
actual run dates, stale status and missing evidence rather than claiming every
planned interval executed. Publish/capture failure must not discard the ledger.

Each fresh seed tests a different generated cohort. A changed diagnostic pass
rate across those cohorts is not a measured before/after improvement. Compare
candidate changes on paired frozen input hashes before claiming improvement.
Property-level splits remain frozen and only development cases reach model
authors/reviewers. Keep validation/holdout rows out of their context.

## Separate public journals

`latest-monitor.json` is a fifth isolated completed-result journal, alongside
the unchanged full-roster, subscription, recovery and productive-work journals.
It contains run/source identity, generated/check counts and artifact links, with
`modelRequests:0`. It excludes account quota, costs, prompts, private artifacts,
customer/property content and model prose. A monitor cannot replace an older
full-service or productive-work record.

`latest-pipeline.json` supplies current-run activity. The observer runs in a
separate Actions job with `actions:read` and `contents:write`; it has **no APINEX
secret** and never executes model artifacts. It polls the exact run attempt's
generation job and known cycle step every 45 seconds, for at most 85 minutes.
The observer ignores its own job and exits when generation becomes terminal.
The final status publisher downloads the actual retained cycle artifact and
fills known completed counts. Publication is compare-and-swap, never force.

Commands:

```sh
node --use-env-proxy organization/pipeline-progress.mjs watch --source PINNED_RUNTIME_SHA --interval-ms 45000 --runtime-ms 5100000
node --use-env-proxy organization/pipeline-progress.mjs publish --source PINNED_RUNTIME_SHA --cycle publish-input/cloud-output/cycle.json
```

Set `ROOF_PIPELINE_WORKFLOW=roof-monitor.yml` for the monitor observer and final
publisher; the default is `roof-cloud.yml`. These are the only allowed paths.
Set `ROOF_CLOUD_PUBLIC_WORKFLOW=roof-monitor.yml` for its completed monitor
journal publisher, together with `ROOF_CLOUD_PUBLIC_PROFILE=deterministic-monitoring`.
A different public workflow is forbidden for paid/productive journals. Both
workflows name the generation job `generate-review-and-retain` and use the
known cycle step `Generate cases, run the application and independently review reports`.
The observer checks the Actions run's ID, attempt, workflow path and workflow
head SHA separately from the pinned runtime SHA. The final cycle must bind that
runtime SHA. An older execution cannot replace a newer execution. The same
attempt cannot change source or regress its timestamp. Its final artifact counts
have higher authority than later observer heartbeats; a CAS loser re-reads once
and respects that final record. A second final artifact with changed counts in
the same attempt is rejected. Review-existing runs show zero new reports and
zero fresh numerical/PDF checks; retained baseline evidence is labeled separately. A failed publisher retains the previous journal.

## Pipeline JSON contract

The schema contains `schemaVersion:1`, `repository`, `workflow`, `generatedAt`,
`sourceRevision`, `run:{id,attempt,url,startedAt,pipelineResult}`, `status`,
`heartbeatSequence`, `final`, `reportArtifact:{available,url}`, `stages` and
`scope`. Each stage has `id`, `status`, nullable `completed`/`total`, `unit`,
`updatedAt`, and a safe fixed `code`.

Stage IDs are `generate`, `compare`, `review`, `propose`, `verify`, `release`.
Statuses are `running`, `waiting`, `complete`, `failed`, `blocked`, `paused`,
`unknown`, `skipped`. Units are `reports`, `checks`, `reviews`, `proposals`,
`candidates`, `releases`. Live grouped generation/comparison/model work uses
`STEP_GROUPED` and unknown counts; step success alone does not certify a station
or measurement. Completed artifacts supply exact report/PDF counts, diagnostic
failures, independent reviews and actual advisory author proposals. Proposal
completion does not imply a code change. Code verification and release remain
`skipped` with `NO_AUTOMATIC_CODE_CHANGE`. Monitor-only model review is skipped
with `DETERMINISTIC_MONITOR_NO_INFERENCE`.

`complete` at the run level means the workflow execution completed; inspect the
comparison stage for diagnostic failures. `productionReleaseApproved` and
`fieldAccuracyValidated` always remain false. The dashboard should downgrade a
running record after five minutes without a valid heartbeat, and display future
or malformed timestamps as unverified. It must not combine differently dated
journals into an invented single batch or infer percentage from unknown totals.

## Validation and rollout

Tests cover zero-inference monitoring with configured credentials, unchanged
previous charges, work request limits, isolated/public allowlists, actual step
mapping, absent completion counts, numeric failures, source/run mismatches,
CAS/final authority, stale writes and observer deadline/own-job exit. The parent
workflow change and dashboard use this contract; review them independently.
Run source CI before updating the immutable main workflow pin. Verify one actual
deterministic hosted cycle, its report archive/PDF counts, restored state and both
public journals before describing the recurring service as deployed. Roll back
the runtime source pin on regression; never roll back or reset the shared ledger.
