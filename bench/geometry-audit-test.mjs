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

const off = RM.audit(facets, [{ type: 'valley', facets: ['F1', 'F2'], path: [ll(2.5, 0), ll(2.5, 2)] }]);
const mismatch = off.issues.filter((x) => x.code === 'shared-edge-off-facet');
assert.equal(mismatch.length, 2, 'a shared line inside both facets fails both ownership checks');
assert.ok(mismatch.every((x) => x.distanceM > 0.49), 'the reported mismatch retains its measured distance');
assert.equal(off.ok, false, 'a shared-edge ownership mismatch is export-blocking');

const missing = RM.audit(facets, [{ type: 'hip', facets: ['F9'], path: [ll(2, 0), ll(2, 2)] }]);
assert.ok(missing.issues.some((x) => x.code === 'shared-edge-missing-facet'),
  'a stale facet reference is export-blocking');
assert.equal(missing.ok, false);

const manual = RM.audit(facets, [{ type: 'ridge', path: [ll(2.5, 0), ll(2.5, 2)] }]);
assert.equal(manual.issues.some((x) => x.code.startsWith('shared-edge-')), false,
  'legacy and manual lines without ownership metadata are not assigned invented owners');

console.log('ok shared-edge topology audit');
