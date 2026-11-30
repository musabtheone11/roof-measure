import assert from 'node:assert/strict';
import RM from '../roofmodel.js';

const D = 1 / 111320;
const ll = (x, y) => ({ lat: y * D, lng: x * D });
const ring = (x0, y0, x1, y1) => [ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1)];
const facets = [
  { name: 'F1', path: ring(0, 0, 2, 2) },
  { name: 'F2', path: ring(2, 0, 4, 2) },
];

const valid = RM.audit(facets, [{ type: 'ridge', facets: ['F1', 'F2'], path: [ll(2, 0), ll(2, 2)] }]);
assert.equal(valid.issues.some((x) => x.code.startsWith('shared-edge-')), false,
  'a ridge on both owning facet boundaries passes');

const near = RM.audit(facets, [{ type: 'ridge', facets: ['F1'], path: [ll(2.2, 0), ll(2.2, 2)] }]);
const nearMismatch = near.issues.filter((x) => x.code === 'shared-edge-near-facet');
assert.equal(nearMismatch.length, 1, 'a one-to-four pixel trace mismatch remains visible as a warning');
assert.equal(nearMismatch[0].severity, 'warn');
assert.equal(near.ok, true, 'routine source and trace tolerance does not block report export');
assert.ok(near.issues.some((x) => x.code === 'shared-edge-owner-mismatch'),
  'incomplete saved owner metadata remains visible without blocking sound geometry');

const off = RM.audit(facets, [{ type: 'valley', facets: ['F1', 'F2'], path: [ll(2.5, 0), ll(2.5, 2)] }]);
const mismatch = off.issues.filter((x) => x.code === 'shared-edge-off-facet');
assert.equal(mismatch.length, 1, 'a shared line without two supporting boundaries produces one actionable error');
assert.equal(mismatch[0].supportCount, 0);
assert.ok(mismatch[0].distanceM > 0.49, 'the reported mismatch retains its measured distance');
assert.equal(off.ok, false, 'unsupported shared-edge geometry is export-blocking');

const missing = RM.audit(facets, [{ type: 'hip', facets: ['F9'], path: [ll(2, 0), ll(2, 2)] }]);
assert.ok(missing.issues.some((x) => x.code === 'shared-edge-owner-mismatch'),
  'a stale facet reference is retained as diagnostic metadata');
assert.equal(missing.ok, true, 'stale owner names do not block geometrically supported shared edges');

const manualValid = RM.audit(facets, [{ type: 'ridge', path: [ll(2, 0), ll(2, 2)] }]);
assert.equal(manualValid.issues.some((x) => x.code.startsWith('shared-edge-')), false,
  'legacy and manual shared lines pass when two facet boundaries support them');

const manualOff = RM.audit(facets, [{ type: 'ridge', path: [ll(2.5, 0), ll(2.5, 2)] }]);
assert.ok(manualOff.issues.some((x) => x.code === 'shared-edge-off-facet'),
  'manual shared lines still fail when geometry has no two supporting facet boundaries');
assert.equal(manualOff.ok, false);

const traceCrumb = RM.audit(facets, [{ type: 'hip', path: [ll(2.5, 0), ll(2.5, 0.9)] }]);
const crumbIssue = traceCrumb.issues.find((x) => x.code === 'shared-edge-short-unsupported');
assert.ok(crumbIssue, 'a below-materiality unsupported trace fragment remains visible');
assert.ok(crumbIssue.lengthFt < 4);
assert.equal(traceCrumb.ok, true, 'a short trace fragment cannot stop the automatic report');

console.log('ok shared-edge topology audit');
