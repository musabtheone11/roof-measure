import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const automaticSource = fs.readFileSync(new URL('../auto-review.js', import.meta.url), 'utf8');

function context(overrides = {}) {
  let recomputations = 0;
  const state = overrides.state || {
    solar: { name: 'buildings/test', imageryQuality: 'HIGH', boundingBox: { sw: {}, ne: {} } },
    trace: { imageryQuality: 'HIGH', imageryDate: { year: 2025, month: 2, day: 11 }, hiddenZones: [] },
    facets: [], edges: [], evidence: [], altFusion: null,
  };
  const logs = [];
  const ctx = vm.createContext({
    state,
    RM: { statusOf: (item) => item.status || 'measured' },
    autoTraceRoof: overrides.autoTraceRoof || (async () => { throw new Error('unexpected trace'); }),
    reviewAutomaticGeometry: overrides.reviewAutomaticGeometry || (() => ({ ok: true, fixed: [] })),
    reviewReportStatus: overrides.reviewReportStatus || (() => ({ status: 'COMPLETE', reasons: [] })),
    reviewLog: (entry) => logs.push(entry),
    recompute: () => { recomputations++; },
    facetStyle: () => ({}), edgeStyle: () => ({}),
    console,
  });
  ctx.window = ctx;
  vm.runInContext(automaticSource, ctx, { filename: 'auto-review.js' });
  return { ctx, state, logs, recomputations: () => recomputations };
}

{
  let calls = 0; let holder;
  holder = context({
    state: {
      solar: { name: 'buildings/test', imageryQuality: 'HIGH', boundingBox: { sw: {}, ne: {} } },
      trace: { imageryQuality: 'HIGH', imageryDate: { year: 2025, month: 2, day: 11 }, hiddenZones: [{ id: 'Z1' }] },
      facets: [], edges: [], evidence: [], altFusion: null,
    },
    autoTraceRoof: async (options) => {
      calls++;
      if (options.altProbe) return { alt: { label: 'dated model', date: '2024-01-08', check: { ok: true, reasons: [] } } };
      holder.state.trace = { imageryQuality: 'HIGH', imageryDate: { year: 2025, month: 2, day: 11 }, hiddenZones: [], alt: { used: true } };
      return { alt: { used: true } };
    },
  });
  const result = await holder.ctx.rmAutomaticReview();
  assert.equal(result.fused, true, 'a separately validated dated model can resolve hidden roof');
  assert.equal(result.remainingHidden, 0);
  assert.equal(calls, 2, 'one probe and one production re-trace are used');
  assert.equal(holder.state.altFusion.approved.automated, true);
  assert.ok(holder.logs.some((entry) => /fusion/.test(entry.action)));
}

{
  const shape = { setOptions() {}, setMap() {} };
  const holder = context({
    state: {
      solar: { name: 'buildings/test', imageryQuality: 'HIGH', boundingBox: { sw: {}, ne: {} } },
      trace: { imageryQuality: 'HIGH', imageryDate: { year: 2025, month: 2, day: 11 }, hiddenZones: [{ id: 'Z1' }] },
      facets: [{ id: 1, status: 'measured', verify: { note: 'side cannot be measured' }, measurementEvidence: { area: { status: 'measured' } }, shape }],
      edges: [], evidence: [], altFusion: null,
    },
    autoTraceRoof: async (options) => ({ alt: { label: options.altProbe.quality, date: '2023-03-04', check: { ok: false, reasons: ['outline mismatch'] } } }),
    reviewReportStatus: () => ({ status: 'REVIEW REQUIRED', reasons: [] }),
  });
  const result = await holder.ctx.rmAutomaticReview();
  assert.equal(result.limited, true);
  assert.equal(result.attempts.length, 2, 'every available alternate quality is checked once');
  assert.equal(holder.state.facets[0].status, 'unresolved');
  assert.equal(holder.state.facets[0].measurementEvidence, null, 'stale evidence is removed when a quantity is withheld');
  assert.match(holder.state.facets[0].missing, /withheld/i);
  assert.equal(holder.state.trace.automation.completed, true);
  assert.ok(holder.logs.some((entry) => /withheld/.test(entry.action)));
}

{
  let removed = 0;
  const shape = { setMap: () => { removed++; } };
  const holder = context({
    state: { solar: null, trace: { hiddenZones: [] }, facets: [{ shape }], edges: [{ shape }], evidence: [], altFusion: null },
    reviewAutomaticGeometry: () => ({ ok: false, fixed: [], errors: [{ code: 'crossing' }] }),
    reviewReportStatus: () => ({ status: 'REVIEW REQUIRED', reasons: [] }),
  });
  const result = await holder.ctx.rmAutomaticReview({ generated: true });
  assert.equal(result.structuralFailure, true);
  assert.equal(removed, 2);
  assert.equal(holder.state.facets.length, 0);
  assert.equal(holder.state.edges.length, 0);
  assert.match(holder.state.trace.failed, /withheld/i);
}

// Status conversion and export behavior live in review.js; exercise the exact
// production functions with a minimal evidence model.
const reviewSource = fs.readFileSync(new URL('../review.js', import.meta.url), 'utf8');
const statusCode = reviewSource.slice(reviewSource.indexOf('function reviewReportStatus('), reviewSource.indexOf('// asked before any export'));
const gateCode = reviewSource.slice(reviewSource.indexOf('function reviewGate('), reviewSource.indexOf('// Geometry errors are different'));
{
  const state = { source: null, facets: [{}], trace: { automation: { completed: true } } };
  const facts = { totals: { hiddenUpperKnown: true, hiddenUpperSloped: 0, inferredSloped: 0, netAreaIssues: [] }, audit: { unclassifiedFt: 0 }, unresolved: [], verify: [], errors: 0, reconcile: { ok: true } };
  const ctx = vm.createContext({
    state,
    RM: {
      auditEvidence: () => ({ ok: false, issues: [{ code: 'hidden', text: 'Hidden side', needs: 'measure it' }] }),
      reportStatus: () => ({ status: 'REVIEW REQUIRED', reasons: [{ code: 'hidden', text: 'Hidden side', needs: 'measure it' }] }),
    },
    serialize: () => ({}), reviewEvidenceContext: () => ({}), reviewState: () => facts, window: {},
    confirm: () => { throw new Error('automatic limited export must not prompt'); },
  });
  vm.runInContext(statusCode + '\n' + gateCode, ctx);
  const status = ctx.reviewReportStatus(facts);
  assert.equal(status.status, 'AUTOMATED LIMITED');
  assert.match(status.reasons[0].needs, /No input is required/);
  assert.equal(ctx.reviewGate(), true, 'Save and Print do not reopen manual review for a limited report');
}

console.log('automatic review: validated fusion, honest withholding, structural fail-safe and no-prompt export pass');
