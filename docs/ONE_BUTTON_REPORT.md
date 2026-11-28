# Automatic residential report

Enter the property address and select **Generate roof report**. Enter in the address field uses the same workflow. Selecting an autocomplete suggestion with Enter resolves that suggestion first. Commercial and Leads retain their existing workflows.

The coordinator in `report-workflow.js` resolves the entered address, obtains accepted Google Solar building data, invokes the existing registered raster tracer (mask, height model and available aerial), then builds the existing Diversity Contracting vector PDF and opens its preview. The report date is automatic. Photo dates describe the actual photographed flight; an undated Static Maps fallback never inherits the height model's date. Manual controls remain under **Advanced tools**.

## Correctness and recovery

- The existing building-selection, raster registration and measurement checks remain authoritative. A neighbouring building is rejected. Failed address resolution cannot fall back to a previously selected roof.
- An unchanged job with existing geometry uses that geometry, preserving manual edits and imported source measurements. In-progress drawing must be finished or cancelled first.
- A report preview can say **REVIEW REQUIRED**. Generating a preview does not certify measurements or approve a building. Save and Print retain the review gate, including rejection if the review component failed to load.
- If tracing yields no measurements, the existing one-page failure report states that no area or length was measured. Missing building data instead opens recovery tools. Unavailable photographs remain unavailable; no model generates measurement imagery.
- Duplicate starts share one in-flight operation. Editing the address, selecting another location or switching mode invalidates the run. Late geocoder, Solar, trace and PDF results cannot publish a stale preview. Editing/import controls are suspended during the run, and a guard immediately before trace mutation prevents overwriting newly added geometry.
- Deadlines: map readiness 20 seconds, geocoding 30 seconds, Solar lookup 45 seconds, trace/layers 120 seconds, PDF 180 seconds. No automatic retries. Timeout cancels the workflow generation and restores the main action; late responses are fenced. These deadlines do not promise interruption of synchronous browser computation.

## Validation ledger

Implemented: automatic coordinator, simplified residential layout, dated RGB cache selection, distinct photo/measurement dates, export gates and recoverable state. Measurement reconstruction algorithms and API NEX inference configuration are unchanged.

`bench/report-imagery-test.mjs` checks actual RGB selection, alternate flights, ambiguous/wrong sources, source-document photo dates and the actual plan inset caption. `tools/dev/one-button-report-test.mjs` exercises the production DOM, tracer and vector PDF using explicitly synthetic Google transport/raster inputs, plus failure and stale-result cases. The older Solar recovery suite retains its original behavior with Advanced tools opened. Both new suites run in CI; browser PDFs/screenshots are retained as CI artifacts.

Synthetic fixtures establish workflow behavior and internal consistency, not independent accuracy for a real property. A production report still depends on Google coverage, credentials, visible roof evidence and required review. Live publication is verified separately from these fixture tests.

Rollback: revert the one-button release commit and redeploy GitHub Pages. Existing job serialization remains compatible; only optional trace raster identity fields were added.
