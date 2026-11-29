# Report plant operations

The Agent activity page is the operations board. Its connected stations show report generation, comparison, independent review, proposed fixes, candidate verification and release. Live states come from observed GitHub Actions jobs; completed counts come from retained report artifacts. Each historical cohort keeps its own run and source date.

```mermaid
flowchart LR
  S[Scheduled batch] --> G[Generate 30 synthetic roofs and reports]
  G --> C[Compare actual tracer with analytic references]
  C --> P[Read back PDF quantities and pages]
  P --> A[Qualified APINEX author]
  A --> R[Independent model critic]
  R -->|Revise or reject| A
  R -->|Evidence ready| I[Engineering implementation]
  I --> V[Independent tests and visual inspection]
  V -->|Failed| I
  V --> H[Repository release policy]
  H --> M[Monitor next batch]
  C -->|Confirmed failure| A
  H -->|Incident| B[Rollback to verified revision]
  B --> M
```

## What runs automatically

- **Every five minutes**, `roof-monitor.yml` checks the last recorded numerical batch. The target is 100 synthetic reports per hour.
  - It starts a batch once 20 minutes have passed since the last full batch started. An incomplete or failed run has a 15-minute cooldown.
  - Each batch is sized from the time since the last batch started, at 100 reports per hour of elapsed time, bounded to 34–100. If GitHub runs the schedule late, the next batch makes up the gap, but never more than one hour's worth.
  - A 30-report batch generates in about 18 s in Actions, so a 100-report batch takes about a minute. The verifier compares the tracer's measurements against independently calculated references and checks the resulting PDF. Report bundles are retained for seven days.
- **Every six hours at 00:07, 06:07, 12:07 and 18:07 UTC:** `roof-cloud.yml` assigns at most two development questions to qualified APINEX authors and independent critics, with at most four new model requests. The weekly Sunday 04:17 UTC model qualification remains separate. Existing provider, concurrency, runtime and allowance limits remain authoritative; the paid wallet cap stays $20 per rolling week.
- **While a batch runs:** a separate observer polls actual Actions steps every 45 seconds, publishing bounded, sanitized progress without model text, credentials or account data. The visible board refreshes once a minute. Grouped steps have unknown individual counts until final evidence exists.

GitHub schedules are best effort. The numerical workflow serializes the due check and the report batch in its own concurrency group. A scheduled check that finds a recent batch skips generation and leaves its published result visible. The board identifies overdue batches and refreshes once a minute. Report generation and observations run on GitHub even when the dashboard is closed.

## Financial state and review authority

The numeric workflow is separate from the model workflow. Its ephemeral store never becomes a financial checkpoint. Model jobs continue restoring their exact predecessor from `roof-cloud.yml` and retaining protected state for 90 days. Missing or uncertain model checkpoints remain blockers; they are never skipped based on an operation label.

Model outputs are advisory. A completed author/reviewer task is not an implemented fix. Candidate verification and release stay inactive until actual change, independent verification and repository approval evidence exists. Model agreement cannot certify real-property measurements or override failed checks or usage limits.

## Evidence and controls

Every generated case retains seed, property group, source hashes, tracer output, analytic comparison and report artifacts. Development, validation and holdout rules remain enforced by the existing runtime. Synthetic references establish known geometry for regression checks; generated PDFs are outputs under test, and fresh seeds do not establish before/after improvement. Field accuracy requires independent real-property measurements.

The public journals keep numeric monitoring, model qualification, route recovery, engineering work and full-roster history separate. Links on the board open exact Actions runs and their downloadable artifacts. Failure and revision paths remain visible. Live progress has no release authority.

Use GitHub Actions **Disable workflow** to pause a schedule, **Enable workflow** to resume, and **Run workflow** for a bounded batch. Allow running model work to checkpoint before pausing. Cancel numeric jobs safely if necessary. Roll back by reverting the deployment commit and restoring the previously verified immutable runtime pin; do not rewrite financial journals or delete uncertain reservations.
