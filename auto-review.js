'use strict';
/* Automatic evidence resolution for the one-button residential workflow.
 * It may reuse a second dated height model only after the existing objective
 * registration/configuration checks pass. Unknown geometry stays unknown.
 */
(function () {
  const qualities = ['HIGH', 'MEDIUM', 'BASE'];
  const iso = (d) => !d ? '' : typeof d === 'string' ? d.slice(0, 10) : `${d.year}-${String(d.month || 1).padStart(2, '0')}-${String(d.day || 1).padStart(2, '0')}`;
  const hidden = () => (state.trace && state.trace.hiddenZones) || [];
  const withholdVerificationItems = () => {
    let n = 0;
    for (const [kind, items] of [['facet', state.facets], ['edge', state.edges]]) for (const item of items) {
      if (!item.verify || RM.statusOf(item) === 'unresolved') continue;
      const note = item.verify.note || 'The available sources cannot establish this item automatically.';
      item.status = 'unresolved'; item.missing = `Automated checks withheld this quantity: ${note}`; item.verify = null;
      // Evidence recorded for the previous status must not survive a change to
      // unresolved.  Leaving it attached would make a later evidence audit
      // appear to support a quantity the automation deliberately withheld.
      item.measurementEvidence = null;
      if (kind === 'facet') item.inferredSqft = 0;
      if (item.shape && typeof item.shape.setOptions === 'function') item.shape.setOptions(kind === 'facet' ? facetStyle(item, false) : edgeStyle(item, false));
      n++;
    }
    if (n) recompute(); return n;
  };
  function discardInvalidAutomaticTrace(message) {
    for (const item of [...state.facets, ...state.edges]) if (item.shape && typeof item.shape.setMap === 'function') item.shape.setMap(null);
    state.facets = []; state.edges = []; state.selected = null;
    state.trace = { ...(state.trace || {}), failed: message, hiddenZones: [], automation: { completed: true, limited: true, structuralFailure: true, at: new Date().toISOString() } };
    recompute();
  }
  window.rmAutomaticReview = async function automaticReview(options = {}) {
    const assertCurrent = typeof options.assertCurrent === 'function' ? options.assertCurrent : () => {};
    const attempts = [], initialHidden = hidden().length; let fused = false;
    if (initialHidden && state.solar && typeof autoTraceRoof === 'function') {
      const current = String((state.trace && state.trace.imageryQuality) || state.solar.imageryQuality || '').toUpperCase();
      for (const quality of qualities.filter((q) => q !== current)) {
        assertCurrent();
        try {
          const probe = await autoTraceRoof({ altProbe: { quality, bbox: state.solar.boundingBox }, quiet: true }); assertCurrent();
          const alt = probe && probe.alt, check = alt && alt.check;
          attempts.push({ quality, available: !!alt, passed: !!(check && check.ok), reasons: check && check.reasons || [] });
          if (!check || !check.ok) continue;
          state.altFusion = { building: state.solar.name, quality, bbox: state.solar.boundingBox, date: alt.date, label: alt.label,
            approved: { at: new Date().toISOString(), automated: true, basis: 'Independent registration, visible-roof height agreement, outline agreement and change checks all passed.' } };
          const result = await autoTraceRoof({ quiet: true }); assertCurrent();
          if (result && result.alt && result.alt.used) {
            fused = true;
            if (typeof reviewLog === 'function') reviewLog({ target: 'roof', action: 'automated second-dataset fusion for canopy-covered roof', source: alt.label, date: alt.date || '', note: `Objective configuration checks passed; hidden zones ${initialHidden} -> ${hidden().length}.` });
            break;
          }
          state.altFusion = null;
        } catch (error) { attempts.push({ quality, available: false, passed: false, error: String(error.message || error) }); state.altFusion = null; }
      }
    }
    const withheld = withholdVerificationItems(); assertCurrent();
    const geometry = typeof reviewAutomaticGeometry === 'function' ? reviewAutomaticGeometry() : { ok: true, fixed: [] };
    if (!geometry.ok && options.generated) {
      discardInvalidAutomaticTrace('Automatic geometry validation could not produce an internally consistent roof. All measurements were withheld; no manual drawing was substituted.');
      return { completed: true, limited: true, fused, attempts, withheld, geometry, structuralFailure: true };
    }
    const limited = hidden().length > 0 || withheld > 0 || !geometry.ok || reviewReportStatus().status !== 'COMPLETE';
    const automation = { completed: true, limited, fused, attempts, withheld, fixed: geometry.fixed || [], initialHidden, remainingHidden: hidden().length, at: new Date().toISOString() };
    state.trace = state.trace || {}; state.trace.automation = automation;
    if (!fused && initialHidden && typeof reviewLog === 'function') reviewLog({ target: 'roof', action: 'automatic alternate-source search completed; hidden quantities withheld', source: 'Available Google dated height models', date: iso(state.trace.imageryDate), note: `${attempts.length} alternate source check${attempts.length === 1 ? '' : 's'}; none supplied evidence that passed every configuration check and resolved the hidden roof.` });
    recompute(); return automation;
  };
})();
