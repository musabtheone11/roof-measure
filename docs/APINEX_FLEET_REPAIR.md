# Model fleet repair: why paid models stopped working (2026-11-28)

Written for the next Codex/Claude session working on `organization/`. It explains what was diagnosed, what changed, what was measured, and what is still open. Every number below comes from ledgers, live runs or tests listed under Evidence. Nothing here is a claim of field accuracy.

## Symptoms

The last full-roster journal (`latest-status.json`, run 46105854684, source 2176b63) showed only 18 of 51 models with a valid contribution:

- 25 never attempted: `MODEL_RECONCILIATION_REQUIRED`
- 2 blocked: `BUDGET_LIMIT` (claude-opus-5.5, claude-fable-5.2)
- 4 failed: `INVALID_AGENT_OUTPUT`
- 1 failed: `TIMEOUT`
- 1 failed: `UPSTREAM_HTTP`
- several peer reviews blocked: `BUDGET_LIMIT`

## Root causes (verified by an independent review; none refuted)

1. **Paid calls were cut at 45 s, and the cut-off calls kept a phantom charge.** Paid chat routes were never streamed and were aborted at 45 s.
   - In the ledger, 15% of paid calls stopped at exactly 45.0 s. Settled paid calls took p50 14.8 s, p90 32.1 s, max 41.3 s.
   - A call aborted after dispatch has no provider usage. Its whole context-window reservation therefore stays charged (`store.mjs` unknown state, up to $0.52 per call), and no code path ever releases it.
   - On 11-28 these holds were $2.68 of the $2.79 charged in the rolling day. The actual reported spend was $0.11. Because the day cap is $3, Opus, Fable and the closing reviews were refused with `BUDGET_LIMIT`.
2. **One timeout blocked a paid model forever.**
   - Each unknown outcome writes `fleet-model-ambiguous-billing`, and `circuitReason` then blocks that paid model permanently.
   - The reconciliation it waits for was never built (`cli.mjs` has no `reconcile`), and APINEX offers no per-request usage endpoint (`/v1/usage`, `/requests`, `/logs`, `/generation` and `/billing` all return 404).
   - As a result six paid models were blocked for good.
   - Free models were already exempt (68d59d1); that is why 20 free models recovered at 898618b.
3. **Truncated answers.**
   - Paid reasoning models spent the 2000-token output cap on hidden reasoning and returned cut-off JSON. Free routes already had 8000 tokens.
   - Three of the older truncations came from the longer v1 prompt and were fixed by v2-compact.
4. **Closing reviewers are picked without regard to cost, with no fallback** (`model-fleet.mjs` closing pass). The first validated agent of another family is chosen even when its reservation is $0.42–$1.05 and a $0.05 reviewer is available. A refusal is not retried with another reviewer. This is **not fixed here**; see Open items.
5. **Provider-side failures.** Image routes return intermittent HTTP 502 (non-JSON body, `Retry-After: 60`); byte-identical requests both succeed and fail. Some free routes occasionally drop the stream (`NETWORK_ERROR`).

## Changes (commits on top of 898618b)

- **Verified paid routes stream.** They are bounded at 120 s and may use 8000 output tokens. A route must be in `PAID_STREAM_USAGE_VERIFIED` (`model-fleet.mjs`) and also have the catalog streaming claim.
  - On 11-28 each listed route was observed live to end its stream with a usage chunk carrying `cost_tokens` under the requested model id: claude-opus-5.5, claude-fable-5.2, claude-sonnet-5.5, deepseek-v4-flash, deepseek-v4-pro, deepseek-v4.1-flash, gemini-3.8-flash and gemini-4-hydrogen. Those calls settle at the provider-reported cost.
  - Every other paid route keeps the non-streamed 45 s / 2000-token path, which settles its completed calls.
- **The other paid routes must not stream.** Streaming them was tried and made things worse:
  - gpt-6-luna, gpt-6.1-terra, gpt-6.2-astra and gpt-6.2-sol send no usage chunk, so the cost stays unknown.
  - gemini-4-argon and gemini-4-carbon fail with `STREAM_USAGE_CONFLICT`.
  - glm-5.3 and glm-5.3-flash fail with `MODEL_MISMATCH`.
  - hy4-preview fails with `STREAM_IDENTITY_CONFLICT`.
  - grok-4.7 still times out at 120 s.
  - Add a route to the set only with new live evidence.
- **The ambiguous-billing block lasts one rolling day, not forever.** The unknown attempt keeps its full reservation in the ledger, so the budget windows stay conservative, and its task is never re-dispatched (tested). Permanent HTTP circuits (401/403/400) are unchanged.
  - This is a deliberate policy change from "blocked until reconciled". Without it the block can never clear, because the reconciliation it waits for does not exist.

Tests: three new or updated fleet tests, all of which fail on 898618b, and the provider's streamed-paid default updated to 8000. All 369 `organization/*.test.mjs` tests pass.

## Measured effect

All runs used the `all-models` profile on isolated copies of the ledger, outside GitHub. No shared state was uploaded. Spend is from the APINEX balance.

| Run | Code | Caps | Attempted | Valid | Reviewed | Committed in ledger | Real spend |
|---|---|---|---|---|---|---|---|
| Last full journal (46105854684) | 2176b63 | $3 | 24 | 18 | — | — | — |
| Unlimited budget, latest shared ledger | 898618b | $1000 | 45 | 38 | 31 | $4.71 (56 unknown) | $0.23 |
| Stream every paid route, fresh ledger | c3925d5 | $3 | 46 | 34 | 26 | $2.98 (16 unknown) | $0.16 |
| **Verified streaming only, fresh ledger** | **0833542** | **$3** | **50** | **39** | **38** | **$1.18 (12 unknown)** | **$0.42** |

Lifting the budget alone lets the budget-blocked rows through, but it hides phantom spend and creates new permanent blocks. It is a workaround, not the fix.

Failures still present in the 0833542 run:

| Failure | Models |
|---|---|
| `TIMEOUT` (45 s non-streamed paid) | glm-5.3, glm-5.3-flash, gpt-6-luna, grok-4.7, kimi-k3.1-pro |
| `INVALID_ORGANIZATION_CONTRACT` | free/gpt-6-luna, free/hy4, muse-spark-1.3 |
| `INVALID_AGENT_OUTPUT` | free/minimax-m3.1-flash |
| `NETWORK_ERROR` | free/deepseek-v4-flash-0731 |
| `UPSTREAM_HTTP` 502 | free/nano-banana-2 |
| `ROUTE_MIGRATION_EVIDENCE_REQUIRED` | free/drex-v2.0 (fresh-ledger artifact; already qualified in the shared ledger) |

The contract failures are genuine model errors, and the validators correctly reject them:
- an extra `actorId` field;
- `reportArtifact` placed at the top level instead of inside `payload`;
- 7,699 of 8,000 tokens spent on reasoning.

## Open items (ranked)

1. **Closing reviewer selection** (`model-fleet.mjs` closing pass): pick the cheapest eligible independent reviewer that passes `budgetCheck`, and fall back once more if it is refused or fails (at most 2 per target). Leave room for the design phase and visual review on the same day window. This alone would have admitted all 5 closing reviews in 46105854684 under the $3 caps.
2. **Five paid routes still time out non-streamed at 45 s.** Options:
   - Ask APINEX to send usage on streams for the GPT routes and to fix the GLM, Gemini and Hy4 stream faults below; once fixed, add those routes to the verified set.
   - Evaluate a longer non-streamed bound under the gateway's observed ~75 s 502.
3. **A reconciliation path for unknown holds** that can only lower a hold, and only with evidence: provider usage by request id (ask APINEX whether it exists), or an invoice. When a rejected stream still carried `cost_tokens`, settle the attempt at that cost.
   - Partly done on 2026-11-29 with wallet evidence; see the update at the end of this file. Settling a rejected stream at its own `cost_tokens` is still open.
4. **Report to APINEX:**
   - GPT routes send no usage chunk when streamed, even with `stream_options.include_usage`.
   - glm-5.3 and glm-5.3-flash streams return a different model id.
   - gemini-4-argon and gemini-4-carbon streams report usage conflicts.
   - hy4-preview has a stream identity conflict.
   - Image routes return intermittent 502s.
5. **Timing.** Holds from 11-28 age out of the rolling day by about 04:15 UTC on 11-29, and the six old paid circuits expire about 01:10 UTC. A manual `cycle` before then will still see `BUDGET_LIMIT`.

## Deploying

`main` pins the organization code by commit in `.github/workflows/roof-cloud.yml`. Moving that pin to the repaired commit is the whole deployment.
- Scheduled `allowance-work` / `allowance-roster` runs use free models with $0 paid spend and are not affected.
- Paid routes run only in a manual `cycle`.
- `roof-monitor.yml` makes no model calls and can stay on 898618b.

## Evidence

- Shared ledger copies: run 46105854684 state (full roster) and run 46176843554 state (latest), downloaded as workflow artifacts.
- Live probes (11-28):
  - streamed glm-5.3-flash: usage with `cost_tokens`;
  - streamed claude-opus-5.5: usage with `cost_tokens` 3792, model id unchanged;
  - streamed gpt-6.2-sol: no usage chunk;
  - `/v1/usage`, `/requests`, `/logs`, `/generation`, `/billing`: 404.
- Independent cross-check by gpt-6.2-sol (OpenAI family) of the first change. It warned that streamed usage might not hold for every paid route. The live rerun confirmed this, which led to the verified-route set.
- Adversarial review: 5 investigators, each checked by 2 skeptics. Every mechanism was confirmed; corrections (commit attribution, latency median, the live schedule on `main`) are incorporated above.

## Update 2026-11-29: one retry after a gateway rejection, and wallet evidence for unknown holds

### What happened in run 46216623569

The first full 51-model run on the repaired code really spent $0.029951 (provider wallet 52.285283 to 52.255332). The ledger charged $2.239482 for it.

- Ten attempts ended in state `unknown`. An unknown attempt keeps its whole reservation, because nothing tells the ledger what the call cost. Nine were paid and held $2.211037 together; claude-fable-5.2 alone held $1.048576.
- Five were paid text calls that failed 5-8 s after dispatch: four with HTTP 503 (`UPSTREAM_HTTP`, JSON error body) and one with `STREAM_INVALID_CHOICE`.
- Five were image calls that got HTTP 502 with a non-JSON body and `Retry-After: 60` within about one second. All five were sent inside the same 60 s.
- $0.743011 was still held from the day before. The rolling-day charge reached $2.982493 of the $3 cap, and five more paid models were refused with `BUDGET_LIMIT` without being called.
- Each unknown text attempt also wrote `fleet-model-ambiguous-billing`, which blocks that paid model for 24 hours.

### Change A: one retry after a fast gateway rejection

A gateway rejection is an HTTP 502, 503 or 504 that arrives within 15 s of dispatch with a readable body and no `usage` or `cost_tokens` in it (`classifyGatewayFailure` in `provider-error.mjs`). Anything else, or any missing fact, is not a rejection.

- Every rejection is recorded as a `gateway-rejection` event on its task. This is always on.
- With `gatewayRetryLimit` above 0 the assignment gets one new attempt. It waits for `Retry-After` first (10 s when the server names none; never more than 65 s; a longer `Retry-After` means no retry). No lease is held during the wait.
- The first attempt is accounted exactly as before: `unknown`, whole reservation charged, model block written. The retry is a new task with its own lease, fence and full reservation, admitted by the unchanged `store.reserve`. If the caps cannot hold both, the retry is not sent.
- No task is dispatched twice. An assignment gets a gateway retry or a format repair, never both. A retry is never retried.
- Image phase: the pause applies to the whole route. The phase waits at most 195 s in total and then stops dispatching (`DESIGN_GATEWAY_COOLDOWN`, no hold created) instead of sending more calls into the cooldown. A retry is only sent when the shared workflow keeps one request free for the visual review.
- Never retried: timeouts, network drops, stream errors, HTTP 429, 500 and 4xx, a 5xx slower than 15 s, typed-decision probes, repair calls.
- Usage in the error body means `usage` or `cost_tokens` as a field anywhere in it: at any depth of a JSON body, inside an array, or written as a field in a non-JSON body such as an event stream. An HTML body is not read.
- A `Retry-After` header that cannot be read as a delay is recorded and not retried.

### Change B: holds are lowered with wallet evidence

`GET /v1/balance` reports the account balance and the calling key's cumulative `spent_usd`. A run reads it before its first paid dispatch and stores the reading as a `fleet-wallet-baseline` event (`wallet-evidence.mjs`). This opens the run's wallet window.

- Only unknown holds of attempts dispatched after that event can be lowered, and only by the process that opened the window. Holds of earlier runs (the $0.743011 from 11-28, and run 46216623569 itself) are never touched.
- The window is reconciled when a paid model is about to be refused on budget (at most three such reconciliations may read the wallet per run), once before the CEO for rows refused earlier, after the text phase, and at the end before `cycle.json` is written.
- The bound is `max(key spend delta, balance drop) - reported cost of settled calls at least 120 s old + 1 micro-dollar`. Each eligible hold becomes `min(hold, bound)`. A hold is eligible 120 s after a recorded gateway rejection and 600 s after anything else (timeout, cut stream, crash).
- Nothing is lowered unless all of this holds: same key as the baseline; two reads 15 s apart with equal key spend; both provider `reserved_usd` figures zero; key spend not decreased; balance drop not below key spend (a top-up shrinks the balance drop only, and is refused); at least one settled paid call of this window that is 120 s old and already visible in the key meter; the ledger total not below the key meter; nothing leased or in flight.
- A refusal changes nothing and writes `fleet-wallet-reconcile-refused` with its code. A lowering writes `hold-reconciled` per hold (reserve, before, after, bound and the readings used) and one `fleet-wallet-reconciled` per pass, in the same transaction.
- `cycle.json` carries aggregates only, in `budget.walletReconciliation` (status, number of reconciliations, amount lowered, last bound, refusal codes, drift amount). The readings themselves stay in the state database, which is uploaded as a private workflow artifact; the API key and the raw key id are never stored.
- A reconciled attempt stays `unknown` and its task is never retried. Its model block lifts only when every unknown hold of that task was lowered to at most $0.01; a larger bound keeps the full 24 hours.
- If the key meter ever exceeds what the ledger charges since the day's first baseline, a `fleet-wallet-drift` event is written and nothing is lowered for that key for 24 hours (after two drifts in 7 days: until `node organization/cli.mjs wallet-drift-reviewed --reason ...`). Holds are never raised.

On the ledger of run 46216623569 this rule gives: bound $0.001507, holds $2.211037 to $0.013563, window charge $0.042008, rolling day $0.785019. A test replays the same five failures on an 11-model paid roster, with a real ledger and a simulated wallet: without the changes two paid models are refused on budget; with them none is, a same-day rerun also fits, and at every checkpoint the ledger holds at least the simulated real spend.

### Why this is safe for money

- A status code alone never lowers a hold and never lifts a block. During a retry both reservations are held in full, so the ledger can only over-count.
- For the eligible unknowns, true cost plus aged settled cost cannot exceed what the key meter shows, if their debits have posted. Capping each hold at the whole bound (not a share of it) keeps every single charge and every hour, day, week, month and workflow sum an upper bound.
- Other users of the key or the account only make the bound larger. A top-up cannot make it smaller than the key meter allows. The key meter is trusted only after it has shown this window's own settled costs.
- A run lowers only its own attempts and does so before its `cycle.json` is written, so the follow-up guard on retained totals is unchanged.
- Both switches are off by default and are set only in the CLI block of `cloud-cycle.mjs`. With the defaults the only differences are the `gateway-rejection` event and a `billingEvidence` flag when an error body carries usage.

Tests: 41 new; all 414 `organization/*.test.mjs` tests pass and no existing assertion was changed. Two of the new tests are controls that also pass on the old code (the replay without the changes, and "no wallet reader, no read"); the other 39 fail without the change.

### Still open

1. **Posting delay is not measured.** Nothing shows how fast the provider posts a debit for a failed call. The 120 s and 600 s ages are judgments. If a debit posts later while both `reserved_usd` figures read 0, a hold can be lowered too far; the drift check records it at the next reading but does not add it back.
2. **The Actions key's `spent_usd` has not been seen to move.** Only the account balance has. Reconciliation refuses (`METER_BEHIND`) until the key meter shows the window's own settled costs. Check the first live run for a `fleet-wallet-reconciled` event, and the next run for no `fleet-wallet-drift`.
3. **The balance moved again after the run.** A read during this work showed balance 52.241029 (was 52.255332) with this session's key still at 1.54169 spent. Either another key spent $0.014303 or a debit posted late; this endpoint cannot tell which.
4. **The rejected stream is still charged by bound, not by its own cost.** gemini-3.8-flash returned a complete answer that the stream reader rejected while its usage chunk carried `cost_tokens` 1506. The reader is not fixed and the attempt is not settled at that cost.
5. **Drift review has no cloud path**, and a reviewed drift is found again while its origin baseline is inside the same rolling day. In the cloud a drift simply returns the fleet to full holds.
6. **`design-review.mjs` and `review-followup.mjs` still block their model on any `fleet-model-ambiguous-billing` event**, with no expiry and no wallet clearance.
7. **A `Retry-After` above 65 s on the image route** is not retried and does not pause the remaining image calls.
8. **Old holds are not corrected.** Those of 11-28 leave the rolling day about 04:15 UTC on 11-29, those of run 46216623569 about 03:17 UTC on 11-30.
9. **A retry that fails again leaves two full holds** until the next reconciliation, and spending by other keys during a run makes the bound larger (holds then stay above one cent and blocks stay).
10. **Closing reviewer selection** (item 1 above) is unchanged.
11. **Deployment.** Nothing is enabled until the pin in `.github/workflows/roof-cloud.yml` moves to this commit.

### Independent review (2026-11-29)

A second reviewer read the change against the ledger of run 46216623569 and the live balance endpoint. No model was called.

Confirmed:

- The replay figures above, with a separate script on a copy of that ledger: bound $0.001507, nine holds $2.211037 to $0.013563, window charge $0.042008, rolling day $0.785019. The four refused models and the refused closing reviewer (gemini-4-argon, gemini-4-hydrogen, gpt-6.2-sol, claude-opus-5.5, gpt-6.2-astra) then pass the budget check.
- A reconciliation at the first budget refusal of that run (about 02:59:44) would wait 88 s and lower four holds to $0.006085 each. The rejected stream stays at its full $0.104858 until it is 600 s old.
- Capping each hold at the whole bound over-counts: N lowered holds sum to N times the bound, and each single hold stays at or above its own true cost when the debits have posted.
- A top-up, spending by another key, a changed key, a failed or malformed read, a second reconciliation of the same attempt and a restarted process were each checked: none lowers a hold further than the key meter allows.
- No existing assertion was removed or changed.

Fixed in this review:

- An error body that named usage below its top level, inside an array, or in a non-JSON event stream was still treated as a clean gateway rejection. It is now billing evidence (see Change A).
- An unreadable `Retry-After` header was treated as no header.

Not fixed, because they are decisions about the rule itself:

1. **A late debit makes the ledger under-count, and nothing adds it back.** Reproduced with a simulated wallet: a 503 after 5 s whose $0.30 debit posts five minutes later has its $1.048576 hold lowered to $0.000001 after 120 s. When the debit posts, the ledger is $0.299999 below real spend. The same run then refuses with `LEDGER_BELOW_METER`, and the next run records the drift and suspends lowering, but the hold stays at $0.000001 and the model stays unblocked. In the worst case (every failed call billed in full and posted 20 minutes late) six reconciliations of one wallet window admitted twelve $1.048576 reservations against the $3 caps.
   - Options: restore the lowered holds of a key to their reservations when a drift is recorded; or run the first live cycle with the lowering computed and logged but not applied.
2. **Provider meters on this account are not known to be prompt.**
   - `GET /v1/subscription` showed `tokens_used` 0 and `tokens_remaining` 1,155,000,000 at 05:18 UTC on 11-29. The ledger holds 115 subscription calls since 11-28 14:32 UTC, and every snapshot before them shows the same 1,155,000,000.
   - The account balance read 52.241029 at 05:08 and 05:18 UTC, $0.014303 below the figure taken after the run, while the reading key's own spend stayed at 1.54169. Whether that is another key or a late debit of the run cannot be told from this endpoint. If it was a late debit, the rule would have left the run's ledger $0.002246 under real spend.
3. **The positive control does not show that the meter has caught up with the hold.** It asks that all settled costs at least 120 s old fit inside the key meter. A hold that failed after the last settled paid call (the five image holds of run 46216623569) has no later settled call behind it. Requiring one aged settled paid call that finished after the hold would replace the fixed 120 s with evidence.
4. **A fast HTTP 504 gets the 120 s class.** A gateway timeout is the one status of the three that says the upstream was reached and may still be working. Only 502 and 503 were observed. Giving 504 the 600 s class costs nothing in the observed cases.
5. `design/manifest.json` and `fleet.design.budget` in `cycle.json` are written before the last reconciliation and can show a higher committed total than `budget.committedUsd`. Nothing reads them as a guard.

