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
