'use strict';
/* The residential entry point. Existing tracing, source checks and PDF rendering
 * remain the authorities; this only coordinates them and exposes one action. */
(function () {
  const button = $('#btnGenerateReport'), output = $('#reportWorkflowStatus');
  if (!button || !output) return;
  let pending = null, generation = 0, cancelRun = null;
  const workflow = window.rmReportWorkflow = { busy: false, phase: 'idle', message: output.textContent.trim(), reportStatus: null, error: null };
  const residential = () => !document.body.classList.contains('mode-com') && !document.body.classList.contains('mode-lead');
  const query = () => $('#address').value.trim();
  function status(phase, message) {
    Object.assign(workflow, { phase, message });
    output.textContent = message; output.dataset.phase = phase;
    button.textContent = workflow.busy ? message : 'Generate roof report';
  }
  function reveal(id) {
    const element = $(id); if (!element) return;
    for (let node = element; node; node = node.parentElement) if (node.tagName === 'DETAILS') node.open = true;
    element.scrollIntoView({ block: 'nearest' });
  }
  function invalidateRequests() {
    state.addressRequestEpoch++; state.solarRequestEpoch++;
    window.__rmTraceRequest = (window.__rmTraceRequest || 0) + 1;
    $('#btnSolar').disabled = !state.location; $('#btnSolar').textContent = 'Get roof data';
    $('#btnAuto').disabled = !state.solar;
  }
  function blocked(message, panel) {
    const error = new Error(message); error.workflowBlocked = true; error.panel = panel; return error;
  }
  window.rmGenerateRoofReport = function generateRoofReport() {
    if (pending) return pending;
    if (!residential()) return Promise.resolve({ status: 'blocked' });
    const run = ++generation;
    let valid = true, locationEpoch = null, acceptedAddress = null, acceptedQuery = query(), rejection;
    const cancelled = new Promise((_, reject) => { rejection = reject; });
    // The cancellation promise is also observed before the first async boundary.
    cancelled.catch(() => {});
    const cancel = (message) => {
      if (!valid) return;
      valid = false; invalidateRequests();
      rejection(blocked(message));
    };
    const assertCurrent = () => {
      if (!valid || generation !== run || !residential() || query() !== acceptedQuery ||
          (locationEpoch !== null && (locationGeneration() !== locationEpoch || state.address !== acceptedAddress))) {
        throw blocked('The property changed. Press Generate roof report for the current address.');
      }
    };
    async function step(label, action, timeoutMs) {
      assertCurrent(); status('working', label);
      let deadline, monitor;
      const limit = new Promise((_, reject) => {
        deadline = setTimeout(() => { cancel(label + ' timed out. Check your connection and try Generate roof report again.'); }, timeoutMs);
        monitor = setInterval(() => { try { assertCurrent(); } catch (error) { cancel(error.message); reject(error); } }, 200);
      });
      try { return await Promise.race([Promise.resolve().then(action), limit, cancelled]); }
      finally { clearTimeout(deadline); clearInterval(monitor); }
    }
    cancelRun = cancel;
    Object.assign(workflow, { busy: true, error: null, reportStatus: null });
    button.disabled = true; button.setAttribute('aria-busy', 'true');
    const advanced = $('#advancedTools'); if (advanced) advanced.inert = true;
    const editing = ['#map', '#toolbar', '#panelExport', '#panelSummary', '#panelReview'].map(id => $(id)).filter(Boolean);
    const inertBefore = editing.map(element => element.inert);
    editing.forEach(element => { element.inert = true; });
    const preview = $('#reportPreview'); if (preview) preview.hidden = true;
    window.__rmLastReport = null;
    // Supersede pending autocomplete choices before resolving the entered address.
    state.addressRequestEpoch++;
    if (typeof acClose === 'function') { clearTimeout(ac.timer); ac.seq++; acClose(); }
    pending = Promise.resolve().then(async () => {
      try {
        if (typeof reviewReportStatus !== 'function' || typeof reviewGate !== 'function' || typeof reportAction !== 'function' || typeof rpBuild !== 'function') throw blocked('A report component did not load. Reload the page, then press Generate roof report again.');
        if (!acceptedQuery) throw blocked('Enter the property address, then press Generate roof report.', '#panelSetup');
        if (draft) throw blocked('Finish or cancel the shape in Advanced tools, then press Generate roof report.', '#panelTrace');
        const unchanged = state.address === acceptedQuery;
        let existingGeometry = unchanged && (state.facets.length || state.edges.length);
        let generatedGeometry = false;
        if (!existingGeometry) {
          if (!map) {
            if (!state.key) throw blocked('Save your Google Maps API key in Map setup, then press Generate roof report.', '#mapSetup');
            await step('Loading the map…', () => new Promise(resolve => {
              const poll = () => { if (!valid || map) return resolve(); setTimeout(poll, 100); }; poll();
            }), 20_000);
          }
          if (!unchanged || !state.location) {
            const resolved = await step('Finding the property…', () => goToAddress(), 30_000);
            if (!resolved) throw blocked('The address could not be resolved. Check it and press Generate roof report again.', '#panelSetup');
            acceptedQuery = query();
          }
          // A normalized alias may resolve to the same location. setLocation
          // preserves that job, so the automatic action must preserve it too.
          existingGeometry = state.facets.length || state.edges.length;
        }
        locationEpoch = locationGeneration(); acceptedAddress = state.address;
        assertCurrent();
        if (!existingGeometry) {
          generatedGeometry = true;
          if (!state.solar || state.solarIssue) await step('Getting roof data…', () => runSolar(), 45_000);
          assertCurrent();
          if (!state.solar || state.solarIssue) throw blocked(state.solarIssue?.message || 'Roof data is unavailable. Use Advanced tools to select the roof or supply another source.', '#panelAuto');
          assertSolarSelection(state.solar, state.location);
          const source = state.solar;
          try {
            await step('Loading dated imagery and tracing the roof…', () => autoTraceRoof({ assertCurrent: () => {
              assertCurrent();
              if (state.facets.length || state.edges.length || draft) throw blocked('The drawing changed. Your edits were kept; press Generate roof report again.', '#panelTrace');
            } }), 120_000);
            assertCurrent();
            if (state.solar !== source) throw blocked('The roof source changed. Press Generate roof report again.');
            if (!state.facets.length) throw new Error('No roof facets could be measured from the available imagery.');
          } catch (error) {
            if (!valid) throw error;
            assertCurrent();
            if (error.workflowBlocked || state.solar !== source || state.facets.length || state.edges.length) throw error;
            // Existing failure-report format: no invented quantities, explicit review.
            const failure = String(error.message || error).replace(/\s*Trace manually\.?/gi, '').trim() || 'The automatic roof model is unavailable.';
            state.trace = { engine: 'v2.1', failed: failure, buildingName: source.name,
              imageryQuality: source.imageryQuality || null, imageryDate: source.imageryDate || null };
            recompute();
          }
        }
        assertCurrent();
        if (typeof rmAutomaticReview === 'function') {
          await step('Automatically resolving incomplete roof evidence…', () => rmAutomaticReview({ assertCurrent, generated: generatedGeometry }), 180_000);
          assertCurrent();
        }
        const rec = await step('Building the roof report and aerial reference…', () => reportAction('preview', { assertCurrent }), 180_000);
        assertCurrent();
        if (!rec) throw new Error('The report could not be built. Open Advanced tools to review this roof.');
        const reportStatus = typeof reviewReportStatus === 'function' ? reviewReportStatus().status : 'REVIEW REQUIRED';
        workflow.reportStatus = reportStatus;
        const limited = reportStatus === 'AUTOMATED LIMITED';
        const review = !limited && reportStatus !== 'COMPLETE' && reportStatus !== 'ILLUSTRATIVE';
        status(limited ? 'limited' : review ? 'review' : 'ready', limited
          ? 'Automated limited report ready. Unobservable quantities were withheld; no drawing or manual entry is required.'
          : review ? 'Report ready — REVIEW REQUIRED. See the findings in the PDF and Review before export.'
            : 'Report ready. Your PDF is open; use Save PDF or Print.');
        if (review) { const panel = $('#panelReview'); if (panel) panel.open = true; }
        return { status: limited ? 'limited' : review ? 'review' : 'ready', report: rec };
      } catch (error) {
        valid = false;
        let message = String(error.message || error);
        if (state.key) message = message.split(state.key).join('[key]');
        workflow.error = message;
        status(error.workflowBlocked ? 'blocked' : 'failed', message);
        if (preview) preview.hidden = true;
        if (error.panel) reveal(error.panel);
        else if (!error.workflowBlocked) reveal('#advancedTools');
        return { status: error.workflowBlocked ? 'blocked' : 'failed' };
      } finally {
        workflow.busy = false; button.disabled = false; button.removeAttribute('aria-busy'); button.textContent = 'Generate roof report';
        if (advanced) advanced.inert = false;
        editing.forEach((element, index) => { element.inert = inertBefore[index]; });
        cancelRun = null; pending = null;
      }
    });
    return pending;
  };
  button.onclick = window.rmGenerateRoofReport;
  $('#address').addEventListener('input', () => {
    if (cancelRun) cancelRun('The address changed. Press Generate roof report for the new address.');
    else if (workflow.phase === 'ready' || workflow.phase === 'review' || workflow.phase === 'limited') {
      generation++; status('idle', 'Address changed. Press Generate roof report to create its report.');
      const preview = $('#reportPreview'); if (preview) preview.hidden = true;
    }
    state.addressRequestEpoch++;
  });
})();
