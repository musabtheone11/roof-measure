// Independent plant-board browser acceptance. Four public journal snapshots are preserved below.
// Their original source revisions, run IDs and publication times remain distinct. All fetches are mocked;
// generated live-pipeline cases are synthetic and establish no roofing accuracy, inference, or deployment.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {testServer} from './ui-test-server.mjs';
import {TARGET_REPORTS_PER_HOUR} from './roof-monitor-admission.mjs';
const PUBLIC_BASELINE = {"status":{"schemaVersion":1,"repository":"musabtheone11/roof-measure","workflow":"roof-cloud.yml","generatedAt":"2026-11-28T04:15:17.284Z","sourceRevision":"2176b631caf8ea2d2b81b3e6df3d7072a69b8bd4","run":{"id":"46105854684","attempt":1,"url":"https://github.com/musabtheone11/roof-measure/actions/runs/46105854684","pipelineResult":"success","startedAt":"2026-11-28T04:04:55.000Z"},"reportArtifact":{"name":"roof-cloud-reports-46105854684-1","available":true,"url":"https://github.com/musabtheone11/roof-measure/actions/runs/46105854684#artifacts"},"evaluation":{"status":"review-required","attempted":12,"diagnosticPasses":4,"traceFailures":0,"generatedCustomerPDFs":12,"pdfChecked":12,"pdfFailed":0,"browserResult":"success","productionReleaseApproved":false,"fieldAccuracyValidated":false},"models":[{"role":"critique","model":"claude-fable-5.2","team":"independent critique","task":"Audit the revision-to-approval dependency graph: Given scale, source and geometry revisions, enumerate invalid approvals and every downstream quantity/report requiring fresh verification.","reviewerModel":"grok-4.7","status":"blocked","decision":null,"code":"BUDGET_LIMIT","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"extraction","model":"claude-sonnet-5.5","team":"extraction","task":"Propose a multipage selection and rotation correction: Map selected rendered page regions back to source pages with intrinsic rotation, user rotation, crop and scale separated; propose a narrow ingestion patch and regression fixture.","reviewerModel":"deepseek-v4-flash","status":"needs-human","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":0.007274},{"role":"operations","model":"deepseek-v4-flash","team":"operations","task":"Classify provider failures and bounded retries: Classify supplied HTTP errors, Retry-After headers, network interruptions and ambiguous dispatch outcomes into stop, retry, pause or human review.","reviewerModel":"gemini-3.8-flash","status":"needs-human","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":0.000588},{"role":"engineering","model":"deepseek-v4-pro","team":"roof engineering","task":"Derive a closed-form measurement oracle: Derive plan and sloped facet area, slope factors, shared-edge lengths and opening deductions from declared analytic roof geometry.","reviewerModel":"gemini-4-argon","status":"needs-human","decision":"revise","code":"PEER_REVIEW_REVISION_REQUIRED","httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":0.000674},{"role":"verification","model":"deepseek-v4.1-flash","team":"real-case testing","task":"Generate geometry metamorphic tests: Create translated, rotated, reflected and rescaled roof families with explicit invariants for area, edge classification and facet adjacency.","reviewerModel":"glm-5.3","status":"needs-human","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":0.000577},{"role":"operations","model":"drex-v2.0","team":"operations","task":"Route invalid polygon jobs using typed decisions: Classify precomputed polygon diagnostics into reject input, request correction or eligible for deterministic measurement.","reviewerModel":"glm-5.3-flash","status":"complete","decision":"pass","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":0.000419},{"role":"critique","model":"free/claude-opus-4.6","team":"independent critique","task":"Challenge a proposal for hidden uncertainty: Review another agent's dimension/boundary proposal for lost conflicts, invented scale/pitch, unsupported closure and unjustified certainty.","reviewerModel":"gpt-6.2-astra","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"verification","model":"free/claude-sonnet-4.6","team":"real-case testing","task":"Review coordinate patch regressions independently: Challenge the patch against a separate pen/raster coordinate test bank, deriving expected source points from transform definitions.","reviewerModel":"free/gemini-3.1-pro","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"operations","model":"free/deepseek-v4-flash-0731","team":"operations","task":"Generate permanent-error retry counterexamples: Construct account, model, schema and endpoint error scenarios that must stop instead of retrying or silently switching provider.","reviewerModel":"free/glm-5.3","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"engineering","model":"free/deepseek-v4-pro-0813","team":"roof engineering","task":"Review area and edge formulas independently: Re-derive analytic area and true-length results without seeing engine answers, then challenge unit factors, opening scope and shared-edge double counting.","reviewerModel":"free/claude-opus-4.6","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"verification","model":"free/deepseek-v4.1-flash","team":"real-case testing","task":"Generate shared-edge and tiny-facet counterexamples: Create adjacent concave facets, short edge stubs, near-touching components and excluded openings that expose duplicate edges and lost geometry.","reviewerModel":"free/gemini-3.1-pro","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"operations","model":"free/drex-v2.0","team":"operations","task":"Classify unsupported target selections: Classify precomputed pin-to-box/mask evidence into retry same source, repick, alternate source or manual review; do not infer boundaries.","reviewerModel":"free/glm-5.3","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"reference","model":"free/gemini-3.1-pro","team":"reference data","task":"Validate extracted multipage dimensions: Cross-check each extracted value and connecting line against its source page/region and identify contradictory or missing dimensions across pages.","reviewerModel":"free/claude-opus-4.6","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"extraction","model":"free/gemini-3.8-flash","team":"extraction","task":"Challenge page rotation and crop mappings: Independently verify crop bounds and label coordinates after intrinsic rotation, additional user rotation and rendering resize.","reviewerModel":"free/claude-sonnet-4.6","status":"failed","decision":null,"code":"INVALID_AGENT_OUTPUT","httpStatus":null,"attempted":true,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"verification","model":"free/gemini-4-hydrogen","team":"real-case testing","task":"Generate wrong-building selection challenges: Construct selected pin versus provider bbox/mask scenarios including larger neighbors, stale records, missing target, courtyard points and datum displacement.","reviewerModel":"free/qwen-3.8-max","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"reference","model":"free/glm-5.3","team":"reference data","task":"Audit serialized evidence coverage: Compare accepted job artifacts, saved/reopened job schema and report manifests for omitted provenance, unknown statuses, model IDs or source revisions.","reviewerModel":"free/deepseek-v4-pro-0813","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"extraction","model":"free/glm-5.3-flash","team":"extraction","task":"Audit normalized pitch and units independently: Cross-check normalized labels against supplied source crops/OCR alternatives and recompute feet/inches/metric conversions using deterministic rules.","reviewerModel":"free/gpt-6-luna","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"operations","model":"free/glm-5.3-flashx","team":"operations","task":"Generate malformed model-output parser cases: Propose JSON/schema adversarial samples including fences, duplicate keys, NaN, wrong units, extra properties, excessive coordinates and out-of-bounds values.","reviewerModel":"free/claude-sonnet-4.6","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"reporting","model":"free/gpt-6-luna","team":"reporting","task":"Verify exported summary and schedules independently: Read supplied PDF text/box extraction and compare all printed quantities and statuses to the frozen manifest, including subtotal, excluded area and waste.","reviewerModel":"free/glm-5.3-flash","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"reporting","model":"free/hy4","team":"reporting","task":"Review ambiguous manual correction paths: Challenge correction instructions for canopy, conflicting pitch or missing scale; ensure unresolved states remain visible through save and export.","reviewerModel":"free/claude-opus-4.6","status":"failed","decision":null,"code":"INVALID_AGENT_OUTPUT","httpStatus":null,"attempted":true,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"reporting","model":"free/hy4-flash","team":"reporting","task":"Draft actionable recovery instructions: Translate a typed diagnostic into concise user actions for repicking, manual tracing, changing dated imagery or correcting a source reference.","reviewerModel":"free/claude-sonnet-4.6","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"reference","model":"free/kimi-k2.8","team":"reference data","task":"Audit reference retention across job history: Check object/content hash, property split, acquisition date and permission metadata as files are deduplicated, superseded and restored.","reviewerModel":"free/deepseek-v4.1-flash","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"operations","model":"free/kimi-k3","team":"operations","task":"Validate rollback and checkpoint recovery: Review deployment/checkpoint event traces for repeat jobs, older-run reruns, interrupted writes and rollback to a prior verified artifact.","reviewerModel":"free/claude-sonnet-4.6","status":"failed","decision":null,"code":"INVALID_AGENT_OUTPUT","httpStatus":null,"attempted":true,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"verification","model":"free/mimo-v2.6-flash","team":"real-case testing","task":"Generate upload and parser boundary fixtures: Specify malformed, rotated, oversized, low-resolution and multipage inputs that challenge selected-page extraction and resource limits.","reviewerModel":"free/glm-5.3-flashx","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"verification","model":"free/mimo-v2.6-pro","team":"real-case testing","task":"Verify save/reopen and stale-result consistency: Design event-order tests across job switch, same coordinates, same filename, edits during inference, reopening and old async completions.","reviewerModel":"free/kimi-k2.8","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"reporting","model":"free/minimax-m3","team":"reporting","task":"Audit keyboard correction and undo accessibility: Review declared UI controls and event traces for keyboard entry, nearest-vertex selection, escape, undo, redo and recovery after errors.","reviewerModel":"free/gpt-6-luna","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"operations","model":"free/minimax-m3.1-flash","team":"operations","task":"Design interrupted-dispatch recovery tests: Challenge durable dispatch records, reservation release and outcome-unknown jobs when a worker exits between send and response persistence.","reviewerModel":"free/deepseek-v4-flash-0731","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"reporting","model":"free/muse-spark-1.3","team":"reporting","task":"Review rendered plan label legibility: Independently inspect A4/Letter and narrow-screen report exports for collisions, clipped legends, unreadable labels and distorted roof aspect ratio.","reviewerModel":"free/gpt-6-luna","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"engineering","model":"free/qwen-3.8-max","team":"roof engineering","task":"Propose calibrated visible roof outline candidates: From declared overhead source pixels, return only visible outline/facet candidate coordinates with source locators and uncertain intervals; physical quantities are delegated to deterministic code.","reviewerModel":"free/claude-opus-4.6","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"extraction","model":"gemini-3.8-flash","team":"extraction","task":"Triage report pages and orientation: Create a page inventory with page purpose, printed page number, intrinsic/display rotation and all geometry/dimension-bearing regions, including cluttered pages.","reviewerModel":"gpt-6-luna","status":"needs-human","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":0.00112},{"role":"engineering","model":"gemini-4-argon","team":"roof engineering","task":"Challenge occluded roof boundaries: From supplied image and candidate masks, identify shadow, tree occlusion, touching structures and unsupported connections; propose visible boundary candidates only.","reviewerModel":"gpt-6.1-terra","status":"needs-human","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":0.007484},{"role":"critique","model":"gemini-4-carbon","team":"independent critique","task":"Resolve segmentation disagreements into review issues: Compare independent candidate outlines against source evidence, localize divergent boundary intervals and specify the extra view or manual correction needed.","reviewerModel":"free/claude-opus-4.6","status":"failed","decision":null,"code":"TIMEOUT","httpStatus":null,"attempted":true,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":null},{"role":"engineering","model":"gemini-4-hydrogen","team":"roof engineering","task":"Separate selected house from accessory roofs: Check target pin, dated source, mask components and source witnesses to identify main roof versus detached garage, pool structure or neighboring house.","reviewerModel":"free/claude-sonnet-4.6","status":"failed","decision":null,"code":"INVALID_AGENT_OUTPUT","httpStatus":null,"attempted":true,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0.003635},{"role":"reference","model":"glm-5.3","team":"reference data","task":"Audit the cross-stage quantity contract: Trace each required quantity from extraction through geometry and serialization into the report manifest, detecting missing units, provenance, status or dependencies.","reviewerModel":"gpt-6.2-sol","status":"needs-human","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":0.001931},{"role":"extraction","model":"glm-5.3-flash","team":"extraction","task":"Normalize pitch and dimension labels: Parse supplied OCR candidates into typed pitch, length, area and dimensionless values, retaining original text and explicit ambiguity.","reviewerModel":"free/gpt-6-luna","status":"needs-human","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"blocked","reviewCode":"BUDGET_LIMIT","reportedUsd":0.000573},{"role":"reporting","model":"gpt-6-luna","team":"reporting","task":"Reconcile report detail with summary quantities: Review a report manifest and schedules for area, squares, waste, pitch breakdown and edge totals, with explicit unknown quantities excluded from complete totals.","reviewerModel":"free/glm-5.3-flash","status":"needs-human","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"blocked","reviewCode":"BUDGET_LIMIT","reportedUsd":0.000454},{"role":"verification","model":"gpt-6.1-terra","team":"real-case testing","task":"Design the pen coordinate regression matrix: Specify pointer tests across canvas offsets, letterboxing, pan, zoom, CSS scaling, device pixel ratio, rotation and nearest-handle selection.","reviewerModel":"free/gemini-3.8-flash","status":"needs-human","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"blocked","reviewCode":"BUDGET_LIMIT","reportedUsd":0.000859},{"role":"engineering","model":"gpt-6.2-astra","team":"roof engineering","task":"Audit raster registration and facet topology: Challenge CRS, affine inverse, point-sample offset, raster origin, target pin, shared edges, polygon closure and resulting plan/sloped quantities using supplied deterministic evidence.","reviewerModel":"free/claude-opus-4.6","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"engineering","model":"gpt-6.2-sol","team":"roof engineering","task":"Propose the smallest registration defect patch: Using a confirmed failing raster/pin fixture, produce a constrained patch plan and adversarial regression cases covering both the defect and currently correct transforms.","reviewerModel":"free/claude-sonnet-4.6","status":"needs-human","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"blocked","reviewCode":"BUDGET_LIMIT","reportedUsd":0.001748},{"role":"critique","model":"grok-4.7","team":"independent critique","task":"Red-team unsupported completion claims: Find claims that turn synthetic pass, model agreement, visual similarity or API success into field accuracy, completed measurement or deployment success.","reviewerModel":"claude-fable-5.2","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"reporting","model":"hy4-preview","team":"reporting","task":"Design uncertainty correction and recovery steps: For unsupported roof boundaries or failed lookups, specify visible repick, manual-trace and evidence-review steps with clear preserved/changed job state.","reviewerModel":"free/claude-sonnet-4.6","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"reporting","model":"jev-1.13","team":"reporting","task":"Route incomplete report manifests using typed decisions: Classify precomputed manifest coverage and reconciliation facts into complete, review required or failed.","reviewerModel":"free/deepseek-v4-pro-0813","status":"complete","decision":"pass","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"blocked","reviewCode":"BUDGET_LIMIT","reportedUsd":0.000475},{"role":"reference","model":"kimi-k3.1-pro","team":"reference data","task":"Audit source and revision provenance: Check page/region references, content hashes, property identity, dated imagery and file replacement against the current job revision.","reviewerModel":"free/deepseek-v4.1-flash","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"reporting","model":"muse-spark-1.3","team":"reporting","task":"Propose a plan-first report layout: Use supplied rendered boxes and report manifest to place plan, dimensions, facet keys, legends and schedules without changing roof geometry or including segmentation imagery.","reviewerModel":"free/gpt-6-luna","status":"blocked","decision":null,"code":"MODEL_RECONCILIATION_REQUIRED","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"ceo","model":"claude-opus-5.5","team":"executive review","task":"Audit deterministic aggregate metrics and validated specialist findings, prioritize actionable changes, and reject unsupported acceptance. No numeric, quota or release gate can be overridden.","reviewerModel":"gpt-6.2-astra","status":"blocked","decision":null,"code":"BUDGET_LIMIT","httpStatus":null,"attempted":false,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":0},{"role":"reporting","model":"free/nano-banana-2","team":"mobile workspace and accessibility","task":"Design an accessible mobile roof-review workspace.","reviewerModel":"gpt-6.1-terra","status":"failed","decision":"needs-human","code":"UPSTREAM_HTTP","httpStatus":502,"attempted":true,"contributionValidated":false,"reviewStatus":"pending","reviewCode":null,"reportedUsd":null},{"role":"reporting","model":"nano-banana-2","team":"customer report cover and branding","task":"Design a professional customer report cover and brand hierarchy.","reviewerModel":"gpt-6.1-terra","status":"complete","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":null},{"role":"reporting","model":"gpt-image-2.6-flare","team":"icons and roof-edge glossary","task":"Design a consistent icon and roof-edge legend system.","reviewerModel":"gpt-6.1-terra","status":"complete","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":null},{"role":"reporting","model":"gpt-image-2.6-sunburst","team":"Letter typography and measurement schedules","task":"Design professional Letter report typography and summary schedules.","reviewerModel":"gpt-6.1-terra","status":"complete","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":null},{"role":"reporting","model":"seedream-5","team":"grayscale report consistency","task":"Design a consistent grayscale report identity across pages.","reviewerModel":"gpt-6.1-terra","status":"complete","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":null},{"role":"reporting","model":"grok-imagine-2","team":"uncertainty and manual review experience","task":"Design actionable error, uncertainty and manual-review screens.","reviewerModel":"gpt-6.1-terra","status":"complete","decision":"needs-human","code":null,"httpStatus":null,"attempted":true,"contributionValidated":true,"reviewStatus":"complete","reviewCode":null,"reportedUsd":null}],"scope":"Generated synthetic monitoring only; no field accuracy certification or production code promotion","fleet":{"mode":"all-models","catalogCheckedAt":"2026-11-28T04:06:04.192Z","catalogHash":"b8d94621382f0d9cac59a0b0bacd2ff5e2989aecf8288e8e232c67b2868f2b58","rosterCount":51,"assignedCount":51,"attemptedCount":24,"validCount":18,"blockedCount":27,"reviewedCount":13,"textModelCount":45,"designModelCount":6,"unavailableModels":["claude-fable-5.1","free/jev-1.13","gemini-3.1-pro","gpt-5.6-terra","gpt-6-astra","gpt-6-luna-decisions","gpt-6.1-sol","kimi-k3","subq-snap-preview"]},"design":{"assigned":6,"generated":5,"attempted":6,"reviewerModel":"gpt-6.1-terra","reviewCompleted":true,"reviewStatus":"needs-human","conceptOnly":true,"measurementUse":false,"productionApproved":false,"artifactURL":"https://github.com/musabtheone11/roof-measure/actions/runs/46105854684#artifacts"}},"qualification":{"schemaVersion":1,"repository":"musabtheone11/roof-measure","workflow":"roof-cloud.yml","executionProfile":"allowance-roster","generatedAt":"2026-11-28T15:37:34.211Z","sourceRevision":"ef1155c4d750eecef4777b5b63038e82ab602b14","run":{"id":"46159095870","attempt":1,"url":"https://github.com/musabtheone11/roof-measure/actions/runs/46159095870","pipelineResult":"success","startedAt":"2026-11-28T15:17:39.000Z"},"reportArtifact":{"name":"roof-cloud-reports-46159095870-1","available":true,"url":"https://github.com/musabtheone11/roof-measure/actions/runs/46159095870#artifacts"},"models":[{"model":"free/claude-sonnet-4.6","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/deepseek-v4-flash-0731","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/deepseek-v4-pro-0813","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":"PEER_REVIEW_REVISION_REQUIRED"},{"model":"free/deepseek-v4.1-flash","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/drex-v2.0","status":"failed","attempted":true,"contributionValidated":false,"reviewStatus":"pending","code":"UPSTREAM_HTTP"},{"model":"free/gemini-3.1-pro","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/gemini-4-hydrogen","status":"failed","attempted":true,"contributionValidated":false,"reviewStatus":"pending","code":"INVALID_AGENT_OUTPUT"},{"model":"free/glm-5.3","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/glm-5.3-flash","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/glm-5.3-flashx","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/hy4-flash","status":"failed","attempted":true,"contributionValidated":false,"reviewStatus":"pending","code":"INVALID_ORGANIZATION_CONTRACT"},{"model":"free/kimi-k2.8","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/mimo-v2.6-flash","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/mimo-v2.6-pro","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/minimax-m3","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/muse-spark-1.3","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/gemini-3.8-flash","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/hy4","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/kimi-k3","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/minimax-m3.1-flash","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/qwen-3.8-max","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null},{"model":"free/gpt-6-luna","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"blocked","code":null},{"model":"free/claude-opus-4.6","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"complete","code":null}],"summary":{"selectedCount":23,"attemptedCount":23,"validCount":20,"reviewedCount":19},"scope":"Selected subscription model results only; paid and image evidence remains in the separately dated full-roster journal. No field accuracy or production approval."},"work":{"schemaVersion":1,"repository":"musabtheone11/roof-measure","workflow":"roof-cloud.yml","executionProfile":"allowance-work","generatedAt":"2026-11-28T16:52:23.698Z","sourceRevision":"db45e8fdc2955ec9972e4a5de13b5e50d2648ec7","run":{"id":"46167099557","attempt":1,"url":"https://github.com/musabtheone11/roof-measure/actions/runs/46167099557","pipelineResult":"success","startedAt":"2026-11-28T16:48:18.000Z"},"reportArtifact":{"name":"roof-cloud-reports-46167099557-1","available":true,"url":"https://github.com/musabtheone11/roof-measure/actions/runs/46167099557#artifacts"},"summary":{"uniqueModels":3,"workItems":2,"authorTasks":2,"reviewTasks":2,"dispatchedTasks":4,"validatedTasks":4,"independentlyReviewed":2,"awaitingIndependentReview":0,"failed":0,"completedFixes":0},"models":[{"model":"free/qwen-3.8-max","taskCount":1,"validatedTaskCount":1},{"model":"free/claude-sonnet-4.6","taskCount":2,"validatedTaskCount":2},{"model":"free/deepseek-v4-pro-0813","taskCount":1,"validatedTaskCount":1}],"scope":"Scoped productive engineering work; accepted proposals and reviews are not implemented or released fixes. No field accuracy or production approval."},"recovery":{"schemaVersion":1,"repository":"musabtheone11/roof-measure","workflow":"roof-cloud.yml","executionProfile":"allowance-recovery","generatedAt":"2026-11-28T16:19:43.534Z","sourceRevision":"3eff070d1b7ab8230e8bc0ecb941499caf199b14","run":{"id":"46164311066","attempt":1,"url":"https://github.com/musabtheone11/roof-measure/actions/runs/46164311066","pipelineResult":"success","startedAt":"2026-11-28T16:17:00.000Z"},"reportArtifact":{"name":"roof-cloud-reports-46164311066-1","available":true,"url":"https://github.com/musabtheone11/roof-measure/actions/runs/46164311066#artifacts"},"models":[{"model":"free/drex-v2.0","status":"complete","attempted":true,"contributionValidated":true,"reviewStatus":"blocked","code":null},{"model":"free/gemini-4-hydrogen","status":"complete","attempted":true,"contributionValidated":true,"reviewStatus":"blocked","code":null},{"model":"free/hy4-flash","status":"needs-human","attempted":true,"contributionValidated":true,"reviewStatus":"blocked","code":null}],"summary":{"selectedCount":3,"attemptedCount":3,"validCount":3,"reviewedCount":0},"scope":"Recovery journal for three selected subscription routes; counts cover only the model records published by this run. Broad subscription, full-roster and productive-work journals remain separately dated. No field accuracy or production approval."}};
const REPOSITORY='musabtheone11/roof-measure', RAW=`https://raw.githubusercontent.com/${REPOSITORY}/roof-cloud-status/`;
const URLS=Object.fromEntries(['status','qualification','work','recovery','pipeline','monitor'].map(key=>[key,RAW+`latest-${key}.json`]));
const STAGES=['generate','compare','review','propose','verify','release'],UNITS=['reports','checks','reviews','proposals','candidates','releases'];
const now=Date.now(),iso=offset=>new Date(now+offset).toISOString(),artifacts=path.resolve('.devcache/live-plant');
await fs.mkdir(artifacts,{recursive:true});
const clone=value=>structuredClone(value);
function pipeline(overrides={}) {
  return {schemaVersion:1,repository:REPOSITORY,workflow:'roof-cloud.yml',generatedAt:iso(0),sourceRevision:'a'.repeat(40),
    run:{id:'55555',attempt:1,url:`https://github.com/${REPOSITORY}/actions/runs/55555`,startedAt:iso(-120000),pipelineResult:'in_progress'},
    status:'running',heartbeatSequence:3,
    stages:STAGES.map((id,i)=>({id,status:i===0?'running':i>2?'skipped':'waiting',completed:null,total:null,unit:UNITS[i],updatedAt:iso(0),code:i>2?'NO_AUTOMATIC_CODE_CHANGE':'STEP_GROUPED'})),
    reportArtifact:{available:false,url:null},scope:'SYNTHETIC PIPELINE UI TEST — no actual agent activity, roofing accuracy, or deployment evidence.',...overrides};
}
function monitor(overrides={}) {
  return {schemaVersion:1,repository:REPOSITORY,workflow:'roof-monitor.yml',executionProfile:'deterministic-monitoring',generatedAt:iso(0),sourceRevision:'f'.repeat(40),
    run:{id:'65432',attempt:1,url:`https://github.com/${REPOSITORY}/actions/runs/65432`,startedAt:iso(-120000),pipelineResult:'success'},
    reportArtifact:{name:'synthetic-monitor-65432',available:true,url:`https://github.com/${REPOSITORY}/actions/runs/65432#artifacts`},
    evaluation:{status:'review-required',attempted:24,diagnosticPasses:10,traceFailures:0,generatedCustomerPDFs:24,pdfChecked:24,pdfFailed:0,browserResult:'success',productionReleaseApproved:false,fieldAccuracyValidated:false},
    modelRequests:0,productionReleaseApproved:false,fieldAccuracyValidated:false,
    scope:'SYNTHETIC MONITOR UI FIXTURE — no inference, actual property accuracy, or production release evidence.',...overrides};
}
const server=await testServer(process.argv[2]);
let browser;const checks=[],errors=[],unexpected=[],requests=[];
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  const responses=Object.fromEntries(Object.entries(PUBLIC_BASELINE).map(([key,body])=>[key,{status:200,body:clone(body)}]));
  responses.pipeline={status:404,body:{error:'No pipeline journal published'}};
  responses.monitor={status:404,body:{error:'No deterministic monitor journal published'}};
  await context.route('**/*',async route=>{
    const request=route.request(),url=request.url(),key=Object.keys(URLS).find(key=>URLS[key]===url);
    if(key){
      requests.push({key,url,method:request.method(),headers:request.headers()});
      const response=responses[key];
      if(response.abort)return route.abort();
      return route.fulfill({status:response.status,contentType:'application/json',body:JSON.stringify(response.body)});
    }
    if(new URL(url).origin===new URL(server.baseURL).origin)return route.continue();
    unexpected.push(url);return route.abort();
  });
  async function open(){
    const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(/^Company map /.test(message.text()))errors.push(message.text());}); // the map catches its own errors; one is still a failure
    await page.clock.install({time:new Date(now)});
    await page.addInitScript(()=>Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>window.__testVisibility||'visible'}));
    const document=await page.goto(server.baseURL+'/agents.html');assert.equal(document.status(),200);
    await page.waitForFunction(()=>document.querySelector('#report-plant')&&!document.querySelector('#refresh').disabled);
    return page;
  }
  async function refresh(page,response){
    if(response)responses.pipeline=response;
    await Promise.all([page.waitForResponse(URLS.pipeline),page.click('#refresh')]);
    await page.waitForFunction(()=>!document.querySelector('#refresh').disabled);
  }
  async function isolatedPipeline(body,inspect){
    const previous=responses.pipeline;responses.pipeline={status:200,body};
    const probe=await open();
    try{await inspect(probe);}finally{await probe.close();responses.pipeline=previous;}
  }
  const station=(page,id)=>page.locator(`#plant-stations .station[data-stage="${id}"]`);
  async function noClipping(page){
    const layout=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,outside:[...document.querySelectorAll('body *')].map(node=>({tag:node.tagName,id:node.id,class:node.className,left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right})).filter(row=>row.left<0||row.right>innerWidth).slice(0,16)}));
    if(layout.scrollWidth>layout.width)await fs.writeFile(path.join(artifacts,`overflow-${layout.width}.json`),JSON.stringify(layout,null,2));
    assert.equal(layout.scrollWidth<=layout.width,true,`The full plant must fit the viewport without horizontal page scrolling: ${JSON.stringify(layout)}`);
    const overflow=await page.locator('#report-plant .station,#report-plant .station-state').evaluateAll(nodes=>nodes.filter(node=>{
      const box=node.getBoundingClientRect();return box.left<0||box.right>innerWidth;
    }).length);assert.equal(overflow,0,'Station cards and their state labels must remain inside the viewport.');
  }
  async function notCurrentlyRunning(page){
    assert.equal(await page.locator('#plant-stations .station[data-state="running"]').count(),0,'Stale, failed, or terminal records cannot claim currently running stations.');
  }

  // Production totals are independent from measurement passes and model work.
  const savedProduction={monitor:responses.monitor,pipeline:responses.pipeline};
  const productionBatch=monitor({generatedAt:iso(-36*60000),run:{...monitor().run,startedAt:iso(-38*60000)},evaluation:{...monitor().evaluation,attempted:30,diagnosticPasses:16,generatedCustomerPDFs:30,pdfChecked:30,pdfFailed:0}});
  responses.monitor={status:200,body:productionBatch};
  const production=await open();
  assert.equal(await production.locator('#production-generated').innerText(),'30');
  assert.equal(await production.locator('#production-passes').innerText(),'16 of 30');
  assert.equal(await production.locator('#production-review').innerText(),'14');
  assert.equal(await production.locator('#production-completed').getAttribute('datetime'),productionBatch.generatedAt);
  assert.equal(await production.locator('#production-cadence').getAttribute('data-state'),'overdue');
  // Deliberately changed: the target is not in any journal, so the page now says it is the scheduler's setting and not
  // a measured rate. The figure must equal the scheduler's real constant, so it cannot drift from the configuration.
  assert.match(await production.locator('#production-summary').innerText(),new RegExp(`Configured hourly target\\s*${TARGET_REPORTS_PER_HOUR} reports/hour[\\s\\S]*not a measured rate[\\s\\S]*No journal publishes this target`));
  assert.doesNotMatch(await production.locator('#production-summary').innerText(),/Target only/);
  // The date beside the counts is the publication time of the batch shown, with its age and run, from the same record.
  assert.match(await production.locator('#production-summary').innerText(),/This batch published/);
  assert.equal(await production.locator('#production-age').innerText(),'Published 36 minutes ago · run #65432');
  assert.match(await production.locator('#production-cadence').innerText(),/latest batch was published 36 minutes ago; this page calls the next one overdue after 35 minutes\. That limit is this page’s own/);
  const activeNumeric=pipeline({workflow:'roof-monitor.yml'});
  await refresh(production,{status:200,body:activeNumeric});
  assert.equal(await production.locator('#production-cadence').getAttribute('data-state'),'active');
  const engineering=pipeline();engineering.run={...engineering.run,id:'67890',url:`https://github.com/${REPOSITORY}/actions/runs/67890`,startedAt:iso(-60000)};
  await refresh(production,{status:200,body:engineering});
  assert.equal(await production.locator('#production-cadence').getAttribute('data-state'),'overdue','APINEX engineering activity cannot mask an overdue numeric batch.');
  responses.monitor={status:503,body:{error:'Synthetic batch refresh outage'}};await refresh(production);
  assert.equal(await production.locator('#production-generated').innerText(),'30');
  assert.equal(await production.locator('#production-cadence').getAttribute('data-state'),'unknown');
  assert.match(await production.locator('#production-cadence').innerText(),/unverified/);
  assert.equal(await production.locator('#production-completed').getAttribute('datetime'),productionBatch.generatedAt);
  assert.match(await production.locator('#production-cadence').innerText(),/latest read of its journal failed\. The counts shown are from the last loaded record, published 36 minutes ago/);
  await production.setViewportSize({width:320,height:844});await noClipping(production);
  await production.locator('#production-summary').screenshot({path:path.join(artifacts,'production-summary-mobile.png')});
  await production.close();
  // An old batch is dated in days by the page's one age formatter, never in raw minutes; and it is the batch shown that
  // is dated, whatever its outcome, with no figure kept only in the memory of an open tab.
  const oldFailed=monitor({generatedAt:iso(-5*24*3600000-12*60000),run:{...monitor().run,startedAt:iso(-5*24*3600000-14*60000),pipelineResult:'failure'}});
  responses.monitor={status:200,body:oldFailed};responses.pipeline=savedProduction.pipeline;
  const aged=await open();
  assert.equal(await aged.locator('#production-completed').getAttribute('datetime'),oldFailed.generatedAt,'A failed batch is still dated from its own record.');
  assert.equal(await aged.locator('#production-age').innerText(),'Published 5 days ago · run #65432');
  assert.match(await aged.locator('#production-cadence').innerText(),/latest batch was published 5 days ago/);
  assert.match(await aged.locator('#production-cadence').innerText(),/latest batch failed/i);
  assert.match(await aged.locator('#production-cadence').innerText(),/time of the last clean batch is not published/);
  assert.doesNotMatch(await aged.locator('#production-summary').innerText(),/\d{3,} minutes/,'An age is never printed as thousands of minutes.');
  await aged.close();
  // A test-batch journal that cannot be read is said to be unread; it is not reported as "not published" or as a zero.
  responses.monitor={status:503,body:{error:'Synthetic first-read outage'}};
  const unread=await open();
  assert.equal(await unread.locator('#production-state').innerText(),'Batch record not read');
  for(const id of ['production-passes','production-review','production-completed'])assert.equal(await unread.locator('#'+id).innerText(),'Could not be read');
  assert.match(await unread.locator('#production-cadence').innerText(),/could not be read[\s\S]*failed read, not an empty record/);
  assert.match(await unread.locator('#cm-chip-batch').innerText(),/batch record not read/i,'The company map shows the same verdict as the plant.');
  assert.match(await unread.locator('#cm-calls').innerText(),/test-batch record could not be read/i);
  await unread.close();responses.monitor=savedProduction.monitor;responses.pipeline=savedProduction.pipeline;
  checks.push('Production summary distinguishes generated reports from passes/review, flags overdue batches, recognizes only fresh numeric work, and retains unverified saved evidence without inventing an hourly guarantee.');

  // The company map on the four real journal snapshots, at the page's width. The roster record here is days old, so the
  // map must say "recorded", give the record's age and call it an older record, while the recorded reviews are replayed.
  const board=await open();
  await board.waitForFunction(()=>document.querySelector('#company-map').getAttribute('aria-busy')==='false'&&/completed review/.test(document.querySelector('#cm-replay').textContent));
  const rosterRows=PUBLIC_BASELINE.status.models,brief=id=>id.replace(/^free\//,'');
  const completedReviews=rosterRows.filter(row=>row.reviewStatus==='complete'&&rosterRows.some(other=>other.model===row.reviewerModel));
  assert(completedReviews.length>0&&completedReviews.length<rosterRows.filter(row=>row.reviewerModel).length,'The baseline holds completed reviews and reviewers that were only assigned.');
  assert.match(await board.locator('#cm-replay').innerText(),new RegExp(`^Replaying the ${completedReviews.length} completed reviews recorded in roster run #${PUBLIC_BASELINE.status.run.id} \\(published [^)]+, \\d+ (?:hours|days) ago\\)\\. Pacing is for display\\.$`),'The line under the departments names the recorded run, its age and the number of completed reviews.');
  assert.equal(await board.locator('#cm-hub-mode').evaluate(element=>`${element.textContent}|${element.dataset.live}`),'Recorded|false','An old record is never shown as a live run.');
  assert.match(await board.locator('#cm-hub-source').innerText(),new RegExp(`^Roster from full run #${PUBLIC_BASELINE.status.run.id} · published [^(]+\\(\\d+ (?:hours|days) ago\\) · an older record, not current activity$`));
  assert.match(await board.locator('#cm-chip-valid').innerText(),/^\d+ models valid · older roster record$/i,'The first chip gives the count from the records, no roster size, and says the roster record is old.');
  assert.equal(await board.locator('#cm-total,#cm-stat-models,#company-map .cm-hub-num').count(),0);
  assert.doesNotMatch(await board.locator('#company-map .cm-hub,#company-map .cm-top').evaluateAll(nodes=>nodes.map(node=>node.textContent).join(' ')),new RegExp(`\\b${rosterRows.length}\\b`),'The roster size is not shown in the hub or the header.');
  assert.doesNotMatch(await board.locator('#company-map').evaluate(element=>element.textContent),new RegExp(`\\bof ${rosterRows.length}\\b`),'The roster size is never a denominator on the map.');
  assert.equal(await board.locator('#cm-stat-dept').innerText(),'8');
  // every department is drawn with one-line rows and a numbered wire, and no "out · in" pill
  assert.equal(await board.locator('#company-map .cm-dept').count(),8);
  assert.deepEqual(await board.locator('#company-map svg.cm-wires text').allTextContents(),['01','02','03','04','05','06','07','08']);
  assert.equal(await board.locator('#company-map .cm-wire-label').count(),0);
  const faces=await board.locator('#company-map .cm-agent').evaluateAll(rows=>rows.map(row=>({model:row.dataset.model,parts:[...row.children].map(child=>child.className).join(' '),height:Math.round(row.getBoundingClientRect().height),text:row.innerText.replace(/\s+/g,' ').trim(),bar:row.dataset.bar,arrow:row.querySelector('.cm-rev').textContent,review:row.querySelector('.cm-rev').dataset.review||null,label:row.getAttribute('aria-label'),tip:row.title})));
  assert(faces.length>=30,'The departments list their models.');
  for(const row of faces){
    assert.equal(row.parts,'cm-dot cm-model cm-bar cm-rev');assert(row.height<=28,`One line per model: ${JSON.stringify(row)}`);
    assert.doesNotMatch(row.text,/valid|review|failed|blocked|complete|needs you|run ·|\d:\d\d/i,`No status word, run or time on the row face: ${row.text}`);
    assert(row.label&&row.tip.startsWith(row.label.split('. ')[0]),'The words are in the tooltip and the aria-label.');
    // the reviewer is shown only when the row's own latest record names one, bright only when that record says the review completed
    const latestIsRoster=/State from full run/.test(row.tip),record=rosterRows.find(item=>item.model===row.model);
    assert.equal(row.arrow,latestIsRoster?`→ ${brief(record.reviewerModel)}`:'',row.model);
    assert.equal(row.review,latestIsRoster?(record.reviewStatus==='complete'?'complete':'assigned'):null,row.model);
  }
  // a model the full run blocked but a newer journal records as valid shows the newer state: a full bar, named in its tooltip
  const recovered=faces.find(row=>row.model==='free/claude-sonnet-4.6');
  assert.equal(rosterRows.find(row=>row.model==='free/claude-sonnet-4.6').status,'blocked');
  assert.equal(recovered.bar,'full');assert.match(recovered.tip,/valid · your review[\s\S]*State from subscription run #46159095870/);
  assert.match(faces.find(row=>row.model==='gemini-4-hydrogen').tip,/gemini-4-hydrogen: failed/);assert.equal(faces.find(row=>row.model==='gemini-4-hydrogen').bar,'fail');
  assert.equal(faces.find(row=>row.model==='claude-opus-5.5').bar,'none','Blocked in its latest record: the grey stub.');
  // The replay, under the virtual clock: every line the hub shows is one of the completed reviews, each of them is shown
  // within one loop, and no reviewer that was only assigned is ever replayed.
  const recorded=new Set(completedReviews.map(row=>`Replay: ${brief(row.reviewerModel)} reviewed ${brief(row.model)}`)),shown=new Set();let packetsSeen=0;
  for(let step=0;step<completedReviews.length*2+12;step++){
    await board.clock.runFor(650);
    const state=await board.evaluate(()=>({line:document.querySelector('#cm-ticker').textContent,packets:document.querySelectorAll('#company-map .cm-packet').length}));
    if(state.line)shown.add(state.line);packetsSeen=Math.max(packetsSeen,state.packets);
  }
  assert.deepEqual([...shown].filter(line=>!recorded.has(line)),[],'Only completed reviews are replayed.');
  assert.equal(shown.size,recorded.size,'Every completed review of the recorded run is replayed in the loop.');
  assert(packetsSeen>=1&&packetsSeen<=4,`Packets travel the wires and leave them again: ${packetsSeen}`);
  // a hidden tab stops the replay; the hub line stays on the last review it named
  await board.evaluate(()=>{window.__testVisibility='hidden';document.dispatchEvent(new Event('visibilitychange'));});
  const heldLine=await board.locator('#cm-ticker').evaluate(element=>element.textContent);
  await board.clock.runFor(6000);
  assert.deepEqual(await board.evaluate(()=>[document.querySelector('#cm-ticker').textContent,document.querySelectorAll('#company-map .cm-packet').length]),[heldLine,0],'Nothing moves in a hidden tab.');
  await board.evaluate(()=>{window.__testVisibility='visible';document.dispatchEvent(new Event('visibilitychange'));});
  await board.clock.runFor(2500);
  assert.notEqual(await board.locator('#cm-ticker').evaluate(element=>element.textContent),heldLine,'The replay starts again when the tab is visible.');
  await board.setViewportSize({width:390,height:844});await noClipping(board);
  await board.locator('#company-map').screenshot({path:path.join(artifacts,'company-map-phone-390.png')});
  await board.close();
  checks.push('The company map on the real snapshots: one-line rows, numbered wires, no roster size featured, recorded reviews replayed and only those, stopped in a hidden tab, and an old record named as old.');

  const page=await open();
  assert.deepEqual(await page.locator('#plant-stations .station').evaluateAll(nodes=>nodes.map(node=>node.dataset.stage)),STAGES);
  assert.equal(await page.locator('#plant-stations').evaluate(element=>element.tagName),'OL');
  assert.equal(await page.locator('#plant-status').getAttribute('aria-live'),'polite');
  assert.match(await page.locator('#plant-mode').innerText(),/record|journal|unreport|unavailable|not published/i);
  assert.match(await station(page,'generate').innerText(),/12/);
  assert.match(await station(page,'compare').innerText(),/4\s*\/\s*12|4[^\n]*12/);
  assert.match(await station(page,'review').innerText(),/2/);
  assert.match(await station(page,'propose').innerText(),/4/);
  // Deliberately changed: no journal counts implemented fixes, so the station says so in words instead of a fixed "0".
  assert.match(await station(page,'verify').locator('.station-metric').innerText(),/^Not tracked\s*implemented fixes$/i,'Verified PDF checks must not become completed fixes.');
  assert.doesNotMatch(await station(page,'verify').locator('.station-metric').innerText(),/\d/,'No fix count may be shown: no record can back one.');
  assert.match(await station(page,'generate').locator('.station-detail').innerText(),/12 PDFs checked/,'PDF checks remain separately visible from completed fixes.');
  assert.match(await station(page,'release').innerText(),/hold|held|no candidate release|not reported|not recorded|not released|not.*deploy|approval|manual/i);
  for(const id of ['generate','compare']){
    assert.match(await station(page,id).innerText(),new RegExp(PUBLIC_BASELINE.status.run.id));
    assert.equal(await station(page,id).locator('.station-source').getAttribute('href'),`https://github.com/${REPOSITORY}/commit/${PUBLIC_BASELINE.status.sourceRevision}`);
  }
  for(const id of ['review','propose']){
    assert.match(await station(page,id).innerText(),new RegExp(PUBLIC_BASELINE.work.run.id));
    assert.equal(await station(page,id).locator('.station-source').getAttribute('href'),`https://github.com/${REPOSITORY}/commit/${PUBLIC_BASELINE.work.sourceRevision}`);
  }
  for(const [key,data]of Object.entries(PUBLIC_BASELINE)){
    const job=page.locator('#plant-jobs').getByRole('link',{name:new RegExp(data.run.id)});
    assert(await job.count()>0,`${key} keeps its own recorded run in the jobs list.`);
  }
  assert.match(await page.locator('#plant-return-paths').innerText(),/reject|revis/i);
  assert.match(await page.locator('#plant-return-paths').innerText(),/hold|human|rollback/i);
  assert.equal(await page.locator('#agents .agent-card').count(),51);
  assert.equal(await page.locator('#qualification-models li').count(),23);
  assert.equal(await page.locator('#recovery-models li').count(),3);
  assert.equal(await page.locator('#work-counts [data-metric="completedFixes"]').count(),0,'The work panel shows no fix count.');
  assert.doesNotMatch(await page.locator('#report-plant').innerText(),/completed fixes/i);
  checks.push('Actual four public journals remain separate; six station mapping preserves 12 PDFs, 4/12 diagnostics, and shows no fix count that no record supplies.');
  await page.locator('#report-plant').screenshot({path:path.join(artifacts,'recorded-baseline-desktop.png')});
  responses.work={status:503,body:{error:'Synthetic work-journal outage'}};
  await refresh(page,{status:404,body:{error:'No pipeline journal published'}});
  for(const id of ['review','propose','verify'])assert.equal(await station(page,id).getAttribute('data-state'),'unknown');
  assert.match(await page.locator('#plant-jobs [data-journal="work"]').innerText(),/refresh failed|retained/i);
  assert.equal(await page.locator('#work-counts [data-metric="completedFixes"]').count(),0);
  responses.work={status:200,body:clone(PUBLIC_BASELINE.work)};
  checks.push('A scoped work-journal failure retains its evidence and marks dependent stations unverified.');
  const batch=monitor();responses.monitor={status:200,body:batch};
  await refresh(page,{status:404,body:{error:'No pipeline journal published'}});
  assert.match(await station(page,'generate').locator('.station-metric').innerText(),/24/);
  assert.match(await station(page,'compare').locator('.station-metric').innerText(),/10\s*\/\s*24/);
  for(const id of ['generate','compare'])assert.equal(await station(page,id).locator('.station-run').getAttribute('href'),batch.run.url);
  for(const id of ['review','propose'])assert.equal(await station(page,id).locator('.station-run').getAttribute('href'),PUBLIC_BASELINE.work.run.url);
  assert.doesNotMatch(await station(page,'verify').locator('.station-metric').innerText(),/\d/);
  assert.match(await station(page,'generate').locator('.station-detail').innerText(),/24 PDFs checked/);
  assert.equal(await page.locator('#plant-jobs [data-journal="monitor"]').count(),1);
  assert.equal(await page.locator('#run-link').getAttribute('href'),PUBLIC_BASELINE.status.run.url,'The deterministic monitor must not replace the full-roster journal.');
  assert.equal(await page.locator('#agents .agent-card').count(),51);
  responses.monitor={status:503,body:{error:'Synthetic monitor refresh failure'}};
  await refresh(page);
  assert.equal(await station(page,'generate').getAttribute('data-state'),'unknown');
  assert.match(await station(page,'generate').locator('.station-metric').innerText(),/24/,'A failed monitor refresh retains its accepted count and source.');
  assert.equal(await station(page,'generate').locator('.station-run').getAttribute('href'),batch.run.url);
  assert.match(await page.locator('#plant-jobs [data-journal="monitor"]').innerText(),/refresh failed|retained/i);
  responses.monitor={status:200,body:batch};await refresh(page);
  for(const [name,mutate]of [
    ['inference claim',m=>{m.modelRequests=1;}],
    ['accuracy approval',m=>{m.fieldAccuracyValidated=true;}],
    ['release approval',m=>{m.evaluation.productionReleaseApproved=true;}],
    ['wrong workflow',m=>{m.workflow='unrelated.yml';}],
    ['cross-run artifact',m=>{m.reportArtifact.url=`https://github.com/${REPOSITORY}/actions/runs/99999#artifacts`;}],
    ['excess trace failures',m=>{m.evaluation.traceFailures=25;}],
    ['excess generated reports',m=>{m.evaluation.generatedCustomerPDFs=25;}],
    ['excess PDF checks',m=>{m.evaluation.pdfChecked=25;}]
  ]){
    const invalid=clone(batch);invalid.run.id='76543';invalid.run.url=`https://github.com/${REPOSITORY}/actions/runs/76543`;invalid.run.startedAt=iso(-115000);invalid.reportArtifact.url=invalid.run.url+'#artifacts';mutate(invalid);
    responses.monitor={status:200,body:invalid};await refresh(page);
    assert.equal(await station(page,'generate').locator('.station-run').getAttribute('href'),batch.run.url,`${name} must not replace an accepted deterministic monitor.`);
    assert.equal(await station(page,'generate').getAttribute('data-state'),'unknown');
  }
  responses.monitor={status:200,body:batch};await refresh(page);
  const missingPDFs=clone(batch);missingPDFs.run.id='65434';missingPDFs.run.url=`https://github.com/${REPOSITORY}/actions/runs/65434`;
  missingPDFs.run.startedAt=iso(-110000);
  missingPDFs.reportArtifact.url=missingPDFs.run.url+'#artifacts';
  missingPDFs.evaluation={...missingPDFs.evaluation,attempted:12,diagnosticPasses:10,generatedCustomerPDFs:10,pdfChecked:12,pdfFailed:2};
  responses.monitor={status:200,body:missingPDFs};await refresh(page);
  assert.equal(await station(page,'generate').locator('.station-run').getAttribute('href'),missingPDFs.run.url,'Missing PDFs still have explicit failed verification checks; checked may exceed generated without exceeding attempted.');
  assert.match(await station(page,'generate').locator('.station-metric').innerText(),/10/);
  assert.match(await station(page,'generate').locator('.station-detail').innerText(),/12 PDFs checked; 2 PDF failures/);
  const unavailableBatch=clone(batch);unavailableBatch.run.id='65433';unavailableBatch.run.url=`https://github.com/${REPOSITORY}/actions/runs/65433`;
  unavailableBatch.run.startedAt=iso(-100000);
  unavailableBatch.run.pipelineResult='failure';unavailableBatch.reportArtifact={available:false,url:null};
  unavailableBatch.evaluation={status:'cycle-unavailable',attempted:null,diagnosticPasses:null,traceFailures:null,generatedCustomerPDFs:null,pdfChecked:null,pdfFailed:null,browserResult:'failure',productionReleaseApproved:false,fieldAccuracyValidated:false};
  responses.monitor={status:200,body:unavailableBatch};await refresh(page);
  for(const id of ['generate','compare']){
    assert.equal(await station(page,id).getAttribute('data-state'),'failed');
    assert.doesNotMatch(await station(page,id).locator('.station-metric').innerText(),/\b0\b|100\s*%/,'Missing failed-cycle telemetry must not become a fabricated zero or completion percentage.');
  }
  const resumedBatch=monitor();resumedBatch.run.id='65435';resumedBatch.run.url=`https://github.com/${REPOSITORY}/actions/runs/65435`;
  resumedBatch.run.startedAt=iso(-90000);resumedBatch.reportArtifact.url=resumedBatch.run.url+'#artifacts';
  responses.monitor={status:200,body:resumedBatch};await refresh(page);
  checks.push('The separate zero-inference monitor supplies recent report counts without replacing roster/work; failed or contradictory monitor records retain accepted evidence and fail closed.');

  // Focused comparison regression: progress is processed work, not pass count.
  const savedMonitor=responses.monitor;
  const completedComparison=pipeline({status:'complete',final:true,run:{...pipeline().run,pipelineResult:'success'},evaluation:{status:'review-required',attempted:30,diagnosticPasses:14,pdfChecked:30,pdfFailed:0}});
  completedComparison.stages[0]={...completedComparison.stages[0],status:'complete',completed:30,total:30,code:'REPORTS_GENERATED'};
  completedComparison.stages[1]={...completedComparison.stages[1],status:'failed',completed:30,total:30,code:'DIAGNOSTIC_REVIEW_REQUIRED'};
  completedComparison.stages[2]={...completedComparison.stages[2],status:'skipped',completed:0,total:0,code:'DETERMINISTIC_MONITOR_NO_INFERENCE'};
  const sameMonitor=monitor({workflow:completedComparison.workflow,sourceRevision:completedComparison.sourceRevision,run:clone(completedComparison.run),reportArtifact:{available:true,url:completedComparison.run.url+'#artifacts'},evaluation:{...monitor().evaluation,attempted:30,diagnosticPasses:9,generatedCustomerPDFs:30,pdfChecked:30,pdfFailed:0}});
  responses.monitor={status:200,body:sameMonitor};
  await isolatedPipeline(completedComparison,async final=>{
    const compare=station(final,'compare');
    assert.match(await compare.locator('.station-metric').innerText(),/^14\s*\/\s*30\s*numerical checks passed$/);
    assert.match(await compare.locator('.station-detail').innerText(),/30 cases processed\. 16 of 30 cases need review\. All 30 PDFs passed\./);
    assert.equal(await compare.locator('.station-state').innerText(),'Needs review');
    assert.equal(await compare.locator('.station-meter').getAttribute('aria-label'),'14 of 30 numerical checks passed');
    // the test-batch journal of this same run says 9, so both places that show the run say the two records disagree
    assert.match(await compare.locator('.station-detail').innerText(),/test-batch journal for this same run records 9 of 30 passed\. The two records disagree/);
    assert.match(await final.locator('#production-cadence').innerText(),/run heartbeat journal records 14 of 30 passed for this same run\. The two records disagree/);
    // a step this run does not have shows a dash, not "0 / 0"
    assert.match(await station(final,'review').locator('.station-metric').innerText(),/^—\s*reviews$/);
    assert.equal(await station(final,'review').locator('.station-meter').count(),0);
    assert.equal(await final.locator('#agents .agent-card').count(),51);
    await compare.screenshot({path:path.join(artifacts,'comparison-passes-desktop.png')});
    await final.setViewportSize({width:390,height:844});await noClipping(final);await compare.screenshot({path:path.join(artifacts,'comparison-passes-mobile.png')});
  });
  const pdfFailure=clone(completedComparison);pdfFailure.evaluation={...pdfFailure.evaluation,diagnosticPasses:30,pdfChecked:28,pdfFailed:2};pdfFailure.stages[1].completed=28;
  await isolatedPipeline(pdfFailure,async final=>{
    const compare=station(final,'compare');assert.match(await compare.locator('.station-metric').innerText(),/^30\s*\/\s*30\s*numerical checks passed$/);
    assert.equal(await compare.locator('.station-state').innerText(),'PDF checks failed');assert.equal(await compare.getAttribute('data-state'),'failed');
    assert.match(await compare.locator('.station-detail').innerText(),/0 of 30 cases need review\. 28 of 30 PDFs checked\. 2 PDF checks failed\./);
  });
  const monitorFallback=clone(completedComparison);delete monitorFallback.evaluation;
  await isolatedPipeline(monitorFallback,async final=>assert.match(await station(final,'compare').locator('.station-metric').innerText(),/^9\s*\/\s*30\s*numerical checks passed$/));
  for(const mutate of [m=>{m.run.id='77777';m.run.url=`https://github.com/${REPOSITORY}/actions/runs/77777`;m.reportArtifact.url=m.run.url+'#artifacts';},m=>{m.run.attempt=2;},m=>{m.sourceRevision='b'.repeat(40);},m=>{m.workflow='roof-monitor.yml';}]) {
    const mismatch=clone(sameMonitor);mutate(mismatch);responses.monitor={status:200,body:mismatch};
    await isolatedPipeline(monitorFallback,async final=>{
      const compare=station(final,'compare');assert.match(await compare.locator('.station-metric').innerText(),/^30\s*\/\s*30\s*checks processed$/);
      assert.doesNotMatch(await compare.locator('.station-metric').innerText(),/passed/,'Other executions cannot supply this run’s pass counts.');
    });
  }
  responses.monitor={status:200,body:sameMonitor};
  const missingEvaluation=clone(completedComparison);missingEvaluation.evaluation={attempted:null,diagnosticPasses:null,pdfChecked:null,pdfFailed:null};
  await isolatedPipeline(missingEvaluation,async final=>assert.match(await station(final,'compare').locator('.station-metric').innerText(),/^30\s*\/\s*30\s*checks processed$/));
  const runningComparison=clone(completedComparison);runningComparison.final=false;runningComparison.status='running';runningComparison.run.pipelineResult='in_progress';runningComparison.stages[1]={...runningComparison.stages[1],status:'running',completed:11,code:'INDEPENDENT_NUMERICAL_CHECKS'};
  await isolatedPipeline(runningComparison,async running=>{
    assert.match(await station(running,'compare').locator('.station-metric').innerText(),/^11\s*\/\s*30\s*checks processed$/);
    assert.equal(await station(running,'compare').getAttribute('data-state'),'running');
  });
  const groupedComparison=clone(completedComparison);groupedComparison.stages[1]={...groupedComparison.stages[1],status:'waiting',completed:null,total:null,code:'STEP_GROUPED'};
  await isolatedPipeline(groupedComparison,async grouped=>assert.match(await station(grouped,'compare').locator('.station-metric').innerText(),/^—\s*count not published$/));
  const retainedComparison=clone(completedComparison);retainedComparison.evaluation.evidenceMode='retained-baseline';
  await isolatedPipeline(retainedComparison,async retained=>{
    assert.match(await station(retained,'compare').locator('.station-metric').innerText(),/retained numerical checks passed/);
    assert.match(await station(retained,'compare').locator('.station-detail').innerText(),/^Retained baseline\./);
  });
  responses.monitor=savedMonitor;
  checks.push('Final comparison separates inline geometry passes and review cases from processed work and PDF failures; bound monitor fallback, running, grouped, missing and retained states remain honest.');

  const live=pipeline();
  live.stages[0]={...live.stages[0],status:'complete',completed:48,total:48,code:'GENERATED_SYNTHETIC_REPORTS'};
  live.stages[1]={...live.stages[1],status:'running',completed:11,total:48,code:'INDEPENDENT_NUMERICAL_CHECKS'};
  live.stages[2]={...live.stages[2],status:'running',code:'STEP_GROUPED'};
  await refresh(page,{status:200,body:live});
  assert.equal(await page.locator('#report-plant').getAttribute('data-mode'),'pipeline');
  assert.equal(await station(page,'compare').getAttribute('data-state'),'running');
  assert.match(await station(page,'compare').locator('.station-metric').innerText(),/11\s*\/\s*48/);
  assert.doesNotMatch(await station(page,'review').locator('.station-metric').innerText(),/\b0\b|100\s*%/,'Grouped Action steps must not invent station counts.');
  assert.match(await station(page,'review').innerText(),/group|unknown|not reported|unreported/i);
  assert.match(await station(page,'propose').innerText(),/automatic|not implemented|skip|code change/i);
  assert.equal(await page.locator('#plant-run').getAttribute('href'),live.run.url);
  assert.equal(await page.locator('#plant-source').getAttribute('href'),`https://github.com/${REPOSITORY}/commit/${live.sourceRevision}`);
  assert.match(await page.locator('#plant-freshness').innerText(),/fresh|minute|second|recent|heartbeat/i);
  assert.match(await page.locator('#plant-last-checked').innerText(),/\S/);
  checks.push('Fresh heartbeat uses only reported counts; grouped steps and no-code-change stations remain explicit.');
  const staleStation=clone(live);staleStation.heartbeatSequence=4;staleStation.stages[1].updatedAt=iso(-6*60000);
  await refresh(page,{status:200,body:staleStation});
  assert.equal(await station(page,'compare').getAttribute('data-state'),'stale','A fresh run heartbeat does not refresh an old station heartbeat.');
  live.heartbeatSequence=5;
  await refresh(page,{status:200,body:live});

  const releaseClaim=clone(live);releaseClaim.status='complete';releaseClaim.run.pipelineResult='success';
  releaseClaim.evaluation={productionReleaseApproved:true};releaseClaim.stages=releaseClaim.stages.map(row=>({...row,status:'complete',completed:1,total:1,code:null}));
  releaseClaim.stages[2]={...releaseClaim.stages[2],status:'running',completed:null,total:null,code:'CONTRADICTORY_TERMINAL_STAGE'};
  responses.status.body.evaluation.productionReleaseApproved=true;
  await isolatedPipeline(releaseClaim,async terminal=>{
    await notCurrentlyRunning(terminal);
    assert.match(await station(terminal,'release').innerText(),/not.*deploy|no.*deploy|hold|held|no candidate release|approval|manual|not reported|not recorded/i,'A count or approval flag is not a deployment event.');
    assert.doesNotMatch(await station(terminal,'release').innerText(),/deployment succeeded|deployed successfully|production deployed/i);
  });
  responses.status.body=clone(PUBLIC_BASELINE.status);
  checks.push('Terminal monitoring counts and approval flags never establish production deployment.');

  const stale=clone(live);stale.generatedAt=iso(-6*60000);stale.heartbeatSequence=4;
  await isolatedPipeline(stale,async older=>{
    await notCurrentlyRunning(older);
    assert.equal(await older.locator('#plant-status').getAttribute('data-state'),'stale');
    assert.match(await older.locator('#plant-status').innerText(),/stale|old|late|unverified|no.*recent|minutes/i);
  });
  const future=clone(live);future.generatedAt=iso(6*60000);future.heartbeatSequence=5;
  await isolatedPipeline(future,async ahead=>{
    await notCurrentlyRunning(ahead);
    assert.match(await ahead.locator('#report-plant').innerText(),/future|ahead|clock|unverified|freshness/i);
  });
  checks.push('Stale and future-dated running heartbeats do not appear currently active.');

  await refresh(page,{status:200,body:live});
  const retainedRun=await page.locator('#plant-run').getAttribute('href');
  await refresh(page,{status:503,body:{error:'Synthetic public journal outage'}});await notCurrentlyRunning(page);
  assert.equal(await page.locator('#plant-run').getAttribute('href'),retainedRun);
  assert.match(await page.locator('#report-plant').innerText(),/could not|failed|last.*record|retained|unverified/i);
  assert.equal(await page.locator('#agents .agent-card').count(),51,'A heartbeat outage must not erase the model journal.');
  checks.push('A pipeline refresh failure retains prior evidence while removing current-running claims.');
  const initiallyUnavailable=await open();await notCurrentlyRunning(initiallyUnavailable);
  assert.match(await initiallyUnavailable.locator('#report-plant').innerText(),/could not|failed|unavailable|unverified|recorded/i);
  assert.equal(await initiallyUnavailable.locator('#agents .agent-card').count(),51);
  await initiallyUnavailable.close();

  const invalidCases=[
    ['wrong repository',p=>{p.repository='unrelated/project';}],
    ['wrong workflow',p=>{p.workflow='unrelated.yml';}],
    ['mismatched run URL',p=>{p.run.url=`https://github.com/${REPOSITORY}/actions/runs/99999`;}],
    ['unsafe artifact link',p=>{p.reportArtifact={available:true,url:'javascript:alert(1)'};}],
    ['invalid source revision',p=>{p.sourceRevision='not-a-commit';}],
    ['duplicate station',p=>{p.stages[5]=clone(p.stages[0]);}],
    ['impossible counts',p=>{p.stages[0].completed=49;p.stages[0].total=48;}]
  ];
  for(const [index,[name,mutate]]of invalidCases.entries()){
    const invalid=clone(live);invalid.run.id=String(66660+index);invalid.run.url=`https://github.com/${REPOSITORY}/actions/runs/${invalid.run.id}`;
    invalid.run.startedAt=iso(-60000);invalid.sourceRevision='b'.repeat(40);mutate(invalid);await refresh(page,{status:200,body:invalid});
    assert.equal(await page.locator('#plant-run').getAttribute('href'),retainedRun,`${name} must not replace accepted evidence.`);
    await notCurrentlyRunning(page);
    assert.match(await page.locator('#report-plant').innerText(),/could not|invalid|failed|unverified|last.*record|retained/i);
  }
  assert.equal(await page.locator('#report-plant a[href^="javascript:"]').count(),0);
  checks.push('Wrong lineage, unsafe links, duplicate stations, and impossible counters fail closed without replacing accepted evidence.');

  const injection=clone(live);injection.heartbeatSequence=6;injection.scope='<img src=x onerror="window.__plantInjected=true"> SYNTHETIC literal source';
  await refresh(page,{status:200,body:injection});
  assert.equal(await page.evaluate(()=>window.__plantInjected===true),false);
  assert.equal(await page.locator('#report-plant img').count(),0);
  checks.push('Untrusted record text cannot create executable markup.');
  const finalRecord=clone(live);finalRecord.status='complete';finalRecord.heartbeatSequence=9;finalRecord.run.pipelineResult='success';
  finalRecord.stages=finalRecord.stages.map(row=>({...row,status:'complete',completed:48,total:48,code:null}));
  await isolatedPipeline(finalRecord,async terminal=>{
    assert.match(await terminal.locator('#plant-heartbeat').innerText(),/Tick 9\b/);
    for(const sequence of [3,10]){
      const regression=clone(finalRecord);regression.status='running';regression.heartbeatSequence=sequence;regression.run.pipelineResult='in_progress';
      regression.stages[1]={...regression.stages[1],status:'running',completed:1,code:'INDEPENDENT_NUMERICAL_CHECKS'};
      await refresh(terminal,{status:200,body:regression});await notCurrentlyRunning(terminal);
      assert.match(await terminal.locator('#plant-heartbeat').innerText(),/Tick 9\b/,'The same attempt cannot roll a final heartbeat back to running, even with a larger sequence.');
      assert.match(await station(terminal,'compare').locator('.station-metric').innerText(),/48\s*\/\s*48/);
    }
    const enriched=clone(finalRecord);enriched.final=true;enriched.reportArtifact={available:true,url:finalRecord.run.url+'#artifacts'};
    await refresh(terminal,{status:200,body:enriched});
    assert.equal(await terminal.locator('#plant-evidence').getAttribute('href'),enriched.reportArtifact.url,'A same-tick final publication can enrich the terminal Actions observation with artifact evidence.');
    assert.match(await terminal.locator('#plant-heartbeat').innerText(),/Tick 9\b/);
    const forgedFinal=clone(enriched);forgedFinal.heartbeatSequence=10;forgedFinal.status='running';forgedFinal.run.pipelineResult='in_progress';
    await refresh(terminal,{status:200,body:forgedFinal});await notCurrentlyRunning(terminal);
    assert.match(await terminal.locator('#plant-heartbeat').innerText(),/Tick 9\b/);
    assert.equal(await terminal.locator('#plant-evidence').getAttribute('href'),enriched.reportArtifact.url);
    const retry=clone(live);retry.run.attempt=2;retry.run.startedAt=iso(-110000);retry.heartbeatSequence=1;
    await refresh(terminal,{status:200,body:retry});
    assert.match(await terminal.locator('#plant-run').innerText(),/attempt 2/);
    assert.match(await terminal.locator('#plant-heartbeat').innerText(),/Tick 1\b/);
    assert.equal(await station(terminal,'compare').getAttribute('data-state'),'running','A newer attempt may legitimately restart progress with a new sequence.');
  });
  const newerHeartbeat=clone(live);newerHeartbeat.heartbeatSequence=9;newerHeartbeat.stages[1].completed=22;
  await isolatedPipeline(newerHeartbeat,async running=>{
    const older=clone(live);older.heartbeatSequence=3;older.stages[1].completed=1;
    await refresh(running,{status:200,body:older});
    assert.match(await running.locator('#plant-heartbeat').innerText(),/Tick 9\b/);
    assert.match(await station(running,'compare').locator('.station-metric').innerText(),/22\s*\/\s*48/,'An older heartbeat cannot replace later same-attempt progress.');
  });
  checks.push('Same-attempt heartbeat sequences cannot regress and completed attempts cannot return to running.');
  const incoherentFinal=clone(live);incoherentFinal.final=true;
  await isolatedPipeline(incoherentFinal,async invalid=>{
    assert.equal(await invalid.locator('#report-plant').getAttribute('data-mode'),'recorded');
    await notCurrentlyRunning(invalid);
  });

  const beforeHidden=requests.length;
  await page.evaluate(()=>{window.__testVisibility='hidden';document.dispatchEvent(new Event('visibilitychange'));});
  await page.clock.runFor(120000);assert.equal(requests.length,beforeHidden,'Hidden pages must not poll journals.');
  await page.evaluate(()=>{window.__testVisibility='visible';document.dispatchEvent(new Event('visibilitychange'));});
  await page.clock.runFor(60001);await page.waitForFunction(()=>!document.querySelector('#refresh').disabled);
  assert(requests.length>beforeHidden,'Visible pages resume bounded polling.');
  assert.deepEqual(unexpected,[],'The dashboard must never fetch arbitrary external URLs or call inference.');
  assert.deepEqual(errors,[]);
  for(const request of requests){assert.equal(request.method,'GET');assert.equal(request.headers.authorization,undefined);assert.equal(request.headers.cookie,undefined);}
  checks.push('Visibility-aware polling resumes without credentials, arbitrary external traffic, or inference.');
  await page.setViewportSize({width:320,height:844});await noClipping(page);
  await page.locator('#report-plant').screenshot({path:path.join(artifacts,'plant-mobile-320.png')});
  await page.setViewportSize({width:390,height:844});await noClipping(page);
  await page.locator('#report-plant').screenshot({path:path.join(artifacts,'plant-mobile-390.png')});
  checks.push('Plant stations and state labels fit 320px and 390px viewports.');
  await fs.writeFile(path.join(artifacts,'acceptance.json'),JSON.stringify({schemaVersion:1,fixtureKind:'Four actual public journal snapshots plus explicitly synthetic pipeline perturbations',baseline:Object.fromEntries(Object.entries(PUBLIC_BASELINE).map(([key,value])=>[key,{runId:value.run.id,sourceRevision:value.sourceRevision,generatedAt:value.generatedAt}])),checks,requests:requests.length,errors,unexpected},null,2));
  console.log(`Live plant independent browser acceptance passed: ${checks.length} checks; no inference or external network.`);
} finally {await browser?.close();await server.close();}
