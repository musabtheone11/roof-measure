// node evidence-audit-test.mjs -> exits 1 if an evidence-auditor rule regresses (evidence-audit.js), on made-up geometry.
// Each claim kind is shown supported, unsupported and contradicted where the kind can be contradicted.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const RM = require('../roofmodel.js');
const EA = require('../evidence-audit.js');
const schema = JSON.parse(fs.readFileSync(new URL('../docs/evidence-audit.schema.json', import.meta.url), 'utf8'));

// a plain 6/12 gable, 10 m x 8 m, ridge running east-west at N = 4 m, 3 m eaves; metres east / north of a reference point
const k = RM.scale(30), ref = { lat: 30, lng: -81, kx: k.kx, ky: k.ky };
const LL = ([e, n]) => ({ lat: ref.lat + n / ref.ky, lng: ref.lng + e / ref.kx });
const rect = (e0, n0, e1, n1) => [[e0, n0], [e1, n0], [e1, n1], [e0, n1]].map(LL);
const line = (...pts) => pts.map(LL);
const south = () => ({ name: 'F1', modelId: 'F1', path: rect(0, 0, 10, 4), pitch: 6, slope: 0.5, rms: 0.03, plane: [0, 0.5, 3], status: 'measured', structure: 1 });
const north = () => ({ name: 'F2', modelId: 'F2', path: rect(0, 4, 10, 8), pitch: 6, slope: 0.5, rms: 0.03, plane: [0, -0.5, 7], status: 'measured', structure: 1 });
const job = (extra = {}) => ({ facets: [south(), north()], edges: [], trace: { ref, obstruction: { trees: [] }, hiddenZones: [] }, ...extra });
const claim = (res, kind, subject) => res.claims.find((c) => c.kind === kind && c.subject === subject);
let n = 0; const ok = (cond, what) => { assert.ok(cond, what); n++; };

// ---- schema: every claim the auditor emits fits docs/evidence-audit.schema.json (a small validator, no dependency)
function check(v, s, at) {
  if (s.$ref) s = schema.$defs[s.$ref.split('/').pop()];
  if (s.enum) assert.ok(s.enum.includes(v), `${at}: ${v} not in ${s.enum}`);
  const types = [].concat(s.type || []);
  if (types.length) assert.ok(types.some((t) => t === 'null' ? v === null : t === 'array' ? Array.isArray(v) : t === 'integer' ? Number.isInteger(v) : typeof v === t && !(t === 'object' && (v === null || Array.isArray(v)))), `${at}: wrong type ${typeof v}`);
  if (s.required) for (const r of s.required) assert.ok(v[r] !== undefined, `${at}: missing ${r}`);
  if (s.properties && v && typeof v === 'object') for (const [p, ps] of Object.entries(s.properties)) if (v[p] !== undefined) check(v[p], ps, at + '.' + p);
  if (s.items && Array.isArray(v)) v.forEach((x, i) => check(x, s.items, `${at}[${i}]`));
}

// ---- boundary: an eave under canopy
{
  const eave = { modelId: 'E1', type: 'eave', path: line([0, 0], [10, 0]), factor: 1, status: 'measured', facets: ['F1'] };
  ok(claim(EA.audit(job({ edges: [eave] })), 'boundary', 'E1').verdict === 'supported', 'boundary: a clear eave is supported');
  const near = job({ edges: [eave] }); near.trace.obstruction.trees = [{ kind: 'near', path: rect(-1, -2, 6, 1.5) }];
  ok(claim(EA.audit(near), 'boundary', 'E1').verdict === 'supported', 'boundary: a tree beside the house touches the eave line in plan without hiding it');
  const part = job({ edges: [{ ...eave, status: 'inferred' }] }); part.trace.obstruction.trees = [{ kind: 'overlap', path: rect(-1, -2, 6, 1.5) }];
  const c1 = claim(EA.audit(part), 'boundary', 'E1');
  ok(c1.verdict === 'unsupported' && c1.evidence.find((x) => x.check === 'canopy-share').value >= 0.3, 'boundary: more than 30% of an eave under canopy over the roof is unsupported');
  const engine = job({ edges: [{ ...eave, obscuredFt: 12, status: 'inferred' }] });
  ok(claim(EA.audit(engine), 'boundary', 'E1').verdict === 'unsupported', 'boundary: the length the tracer found under canopy counts too');
  const over = job({ edges: [eave] }); over.trace.obstruction.trees = [{ kind: 'overlap', path: rect(-1, -2, 11, 1.5) }];
  ok(claim(EA.audit(over), 'boundary', 'E1').verdict === 'contradicted', 'boundary: an edge recorded as measured that lies inside canopy over the roof is contradicted');
  const second = job({ edges: [{ ...eave, status: 'inferred', confirmedBy: 'Google Solar API, medium quality' }] }); second.trace.obstruction.trees = [{ kind: 'overlap', path: rect(-1, -2, 6, 1.5) }];
  ok(claim(EA.audit(second), 'boundary', 'E1').verdict === 'supported', 'boundary: an edge located on a second dataset is supported');
}

// ---- pitch: a fitted plane with enough pixels, a tight fit and most of the facet seen
{
  ok(claim(EA.audit(job()), 'pitch', 'F1').verdict === 'supported', 'pitch: 40 m2 of height data with a 3 cm fit is supported');
  const small = job({ facets: [{ ...south(), path: rect(0, 0, 1, 1) }] });
  const c = claim(EA.audit(small), 'pitch', 'F1');
  ok(c.verdict === 'unsupported' && !c.evidence.find((x) => x.check === 'fit-pixels').pass, 'pitch: a 1 m2 facet (about 100 pixels) is unsupported');
  ok(claim(EA.audit(job({ facets: [{ ...south(), rms: 0.2 }] })), 'pitch', 'F1').verdict === 'unsupported', 'pitch: heights scattered 20 cm about the plane are unsupported');
  ok(claim(EA.audit(job({ facets: [{ ...south(), status: 'inferred', inferredSqft: 0.7 * RM.facetMeasure(south()).sloped }] })), 'pitch', 'F1').verdict === 'unsupported', 'pitch: a facet mostly under canopy is unsupported');
  ok(claim(EA.audit(job({ facets: [{ ...south(), fitPx: 5000, path: rect(0, 0, 1, 1) }] })), 'pitch', 'F1').verdict === 'supported', 'pitch: an explicit plane-fit pixel count is used when the tracer records one');
}

// ---- line type: the height change across the line
{
  const ridge = (type, owners = ['F1', 'F2']) => ({ modelId: 'R1', type, path: line([0, 4], [10, 4]), factor: 1, status: 'measured', facets: owners });
  ok(claim(EA.audit(job({ edges: [ridge('ridge')] })), 'line-type', 'R1').verdict === 'supported', 'line type: both planes fall away from a ridge');
  ok(claim(EA.audit(job({ edges: [ridge('hip')] })), 'line-type', 'R1').verdict === 'supported', 'line type: a hip is also a convex crease');
  ok(claim(EA.audit(job({ edges: [ridge('valley')] })), 'line-type', 'R1').verdict === 'contradicted', 'line type: a "valley" where both planes fall away is contradicted');
  ok(claim(EA.audit(job({ edges: [ridge('ridge', ['F1'])] })), 'line-type', 'R1').verdict === 'unsupported', 'line type: a ridge with a plane on one side only is unsupported');
  const noPlanes = job({ edges: [ridge('ridge')] }); noPlanes.facets.forEach((f) => { f.plane = null; });
  ok(claim(EA.audit(noPlanes), 'line-type', 'R1').verdict === 'unsupported', 'line type: no fitted planes, no support');
  ok(claim(EA.audit(job({ edges: [ridge('ridge', [])] })), 'line-type', 'R1').verdict === 'supported', 'line type: a hand-drawn line finds the facets it lies on');
  const eave = { modelId: 'E1', type: 'eave', path: line([0, 0], [10, 0]), factor: 1, facets: ['F1'] };
  ok(claim(EA.audit(job({ edges: [eave] })), 'line-type', 'E1').verdict === 'supported', 'line type: the roof rises away from an eave');
  ok(claim(EA.audit(job({ edges: [{ ...eave, type: 'rake' }] })), 'line-type', 'E1').verdict === 'contradicted', 'line type: a "rake" along a level edge is contradicted');
  const rake = { modelId: 'K1', type: 'rake', path: line([0, 0], [0, 4]), factor: Math.hypot(1, 0.5), facets: ['F1'] };
  ok(claim(EA.audit(job({ edges: [rake] })), 'line-type', 'K1').verdict === 'supported', 'line type: a rake runs up the slope');
  ok(claim(EA.audit(job({ edges: [{ ...rake, type: 'eave' }] })), 'line-type', 'K1').verdict === 'contradicted', 'line type: an "eave" running up the slope is contradicted');
  const flat = job({ facets: [{ ...south(), slope: 0.02, plane: [0, 0.02, 3] }], edges: [eave] });
  ok(claim(EA.audit(flat), 'line-type', 'E1').verdict === 'supported', 'line type: the level edge of a flat plane is an eave');
  // a lower roof east of F1, 2 m lower: the line between them is a step
  const low = { name: 'F3', modelId: 'F3', path: rect(10, 0, 14, 4), pitch: 6, slope: 0.5, rms: 0.03, plane: [0, 0.5, 1], status: 'measured' };
  const step = (type, owners) => ({ modelId: 'S1', type, path: line([10, 0], [10, 4]), factor: 1, facets: owners });
  ok(claim(EA.audit(job({ facets: [south(), north(), low], edges: [step('step', ['F1', 'F3'])] })), 'line-type', 'S1').verdict === 'supported', 'line type: 2 m between the planes at a step');
  ok(claim(EA.audit(job({ facets: [south(), north(), low], edges: [step('step', ['F3'])] })), 'line-type', 'S1').verdict === 'unsupported', 'line type: a step with one plane is unsupported');
  ok(claim(EA.audit(job({ edges: [{ ...ridge('wall') }] })), 'line-type', 'R1').verdict === 'contradicted', 'line type: a "wall" where the planes meet at one height is contradicted');
  const steep = { name: 'F4', modelId: 'F4', path: rect(0, -4, 10, 0), pitch: 3, slope: 0.25, rms: 0.03, plane: [0, 0.25, 3], status: 'measured' };
  const tr = { modelId: 'T1', type: 'transition', path: line([0, 0], [10, 0]), factor: 1, facets: ['F1', 'F4'] };
  ok(claim(EA.audit(job({ facets: [south(), north(), steep], edges: [tr] })), 'line-type', 'T1').verdict === 'supported', 'line type: a transition joins two slopes at one height');
  ok(claim(EA.audit(job({ facets: [south(), north(), low], edges: [{ ...step('transition', ['F1', 'F3']) }] })), 'line-type', 'S1').verdict === 'contradicted', 'line type: a "transition" with a 2 m height break is contradicted');
}

// ---- area in the total
{
  ok(claim(EA.audit(job()), 'area-in-total', 'F1').verdict === 'supported', 'area: a measured facet is supported');
  const sl = RM.facetMeasure(south()).sloped;
  ok(claim(EA.audit(job({ facets: [{ ...south(), status: 'inferred', inferredSqft: 0.3 * sl, evidenceKind: 1 }] })), 'area-in-total', 'F1').verdict === 'unsupported', 'area: 30% inferred under canopy from the plane continuing is unsupported');
  ok(claim(EA.audit(job({ facets: [{ ...south(), status: 'inferred', inferredSqft: 0.03 * sl, evidenceKind: 1 }] })), 'area-in-total', 'F1').verdict === 'supported', 'area: a 3% sliver under canopy stays supported');
  ok(claim(EA.audit(job({ facets: [{ ...south(), status: 'inferred', inferredSqft: 0.3 * sl, evidenceKind: 6 }] })), 'area-in-total', 'F1').verdict === 'supported', 'area: an inferred part taken from a second dataset is supported');
  ok(claim(EA.audit(job({ facets: [{ ...south(), status: 'unresolved' }] })), 'area-in-total', 'F1').verdict === 'unsupported', 'area: an unresolved plane in the total is unsupported');
  const z = job(); z.trace.hiddenZones = [{ id: 'Z1', path: rect(2, 1, 6, 3), planSqft: 86 }];
  ok(claim(EA.audit(z), 'area-in-total', 'Z1').verdict === 'contradicted', 'area: a hidden zone covered by a counted facet is contradicted (hidden zones are in no total)');
  const z2 = job(); z2.trace.hiddenZones = [{ id: 'Z1', path: rect(2, -6, 6, -2), planSqft: 86 }];
  ok(claim(EA.audit(z2), 'area-in-total', 'Z1').verdict === 'supported', 'area: a hidden zone outside every facet is supported');
  const z3 = job({ acceptedHidden: [{ zone: 'Z1', source: 'Dated aerial imagery', date: '2025-01-02' }] }); z3.trace.hiddenZones = [{ id: 'Z1', path: rect(2, 1, 6, 3) }];
  ok(claim(EA.audit(z3), 'area-in-total', 'Z1').verdict === 'supported', 'area: a zone a reviewer carried in from a recorded source is supported');
  ok(!claim(EA.audit(job({ facets: [{ ...south(), excluded: true }, north()] })), 'area-in-total', 'F1'), 'area: a cut-out is not a claim about the total');
}

// ---- values entered by hand
{
  const hand = { ...south(), slope: null, plane: null, pitch: 6, edited: true };
  ok(claim(EA.audit(job({ facets: [hand] })), 'manual-value', 'F1').verdict === 'unsupported', 'manual: a pitch typed in with no record is unsupported');
  const rec = { ...hand, measurementEvidence: { pitch: { status: 'measured', source: 'Site measurement', date: '2026-10-01', basis: 'pitch gauge on the south slope' } } };
  ok(claim(EA.audit(job({ facets: [rec] })), 'manual-value', 'F1').verdict === 'supported', 'manual: a pitch with a recorded site measurement is supported');
  ok(claim(EA.audit(job({ facets: [{ ...hand, verify: { source: 'assumed' } }] })), 'manual-value', 'F1').verdict === 'unsupported', 'manual: the job default pitch is unsupported');
  ok(claim(EA.audit(job({ facets: [{ ...hand, pitch: 10, plane: [0, 0.5, 3] }] })), 'manual-value', 'F1').verdict === 'contradicted', 'manual: 10/12 typed over a fitted 6/12 plane is contradicted');
  const stale = { ...rec, measurementEvidence: { pitch: { ...rec.measurementEvidence.pitch, revision: 'an earlier revision' } } };
  ok(claim(EA.audit(job({ facets: [stale] })), 'manual-value', 'F1').verdict === 'unsupported', 'manual: a record bound to another revision does not count');
  const e = { modelId: 'E1', type: 'rake', path: line([0, 0], [0, 4]), pitch: 8, facets: ['F1'] };
  ok(claim(EA.audit(job({ edges: [e] })), 'manual-value', 'E1').verdict === 'unsupported', 'manual: a pitch override on a line is unsupported without a record');
  ok(claim(EA.audit(job({ edges: [{ ...e, measurementEvidence: { length: { status: 'measured', source: 'Site measurement', date: '2026-10-01', basis: 'tape along the rake' } } }] })), 'manual-value', 'E1').verdict === 'supported', 'manual: a line pitch with a recorded measurement is supported');
}

// ---- output contract and effect on the report: flag, never block
{
  const j = job({ edges: [{ modelId: 'R1', type: 'valley', path: line([0, 4], [10, 4]), factor: 1, facets: ['F1', 'F2'] }] });
  j.trace.obstruction.trees = [{ kind: 'overlap', path: rect(-1, -2, 6, 1.5) }]; j.edges.push({ modelId: 'E1', type: 'eave', path: line([0, 0], [10, 0]), factor: 1, status: 'inferred', facets: ['F1'] });
  const res = EA.audit(j);
  check(res, schema, 'result'); n++;
  ok(res.claims.every((c) => c.location && Number.isFinite(c.location.lat) && Number.isFinite(c.location.lng)), 'every claim has a map location');
  ok(res.flagged.some((c) => c.kind === 'boundary') && res.roofFlags.boundary.flagged, 'the boundary claim is in the audit output and flags the roof');
  const reasons = EA.reasons(res);
  ok(reasons.length && reasons.every((r) => /^evidence-(unsupported|contradicted)$/.test(r.code) && r.id && r.quantity && r.needs && r.at), 'a shown flagged claim becomes a REVIEW REQUIRED reason keyed by subject and kind');
  ok(reasons.some((r) => r.id === 'R1') && !reasons.some((r) => r.quantity === 'boundary'), 'only shown kinds reach the report: boundary claims did not separate worse roofs and are listed in the audit only');
  ok(EA.reasons(res, { all: true }).length === res.flagged.length, 'every flagged claim is available to a reviewer on request');
  const tiny = job({ facets: [south(), north(), { ...south(), name: 'F9', modelId: 'F9', path: rect(20, 0, 20.5, 0.5) }] });
  ok(EA.audit(tiny).flagged.some((c) => c.subject === 'F9') && !EA.reasons(EA.audit(tiny)).length, 'a flagged claim carrying under 5% of the roof is listed in the audit, not raised on the report');
  const zone = job(); zone.trace.hiddenZones = [{ id: 'Z1', path: rect(2, 1, 3.5, 2.5) }];
  ok(EA.reasons(EA.audit(zone)).some((r) => r.id === 'Z1'), 'a hidden zone counted in a total is raised even when it is a small part of the roof');
  const st = RM.reportStatus({ facets: 2, reconcileOk: true, extra: reasons });
  ok(st.status === 'REVIEW REQUIRED' && st.reasons.some((r) => r.code === 'evidence-contradicted'), 'flags make the report REVIEW REQUIRED with the claim listed');
  ok(RM.audit(j.facets, j.edges).issues.every((x) => !String(x.code).startsWith('evidence')), 'flags are not geometry errors: they never reach the blocking geometry gate');
  ok(RM.reportStatus({ facets: 2, reconcileOk: true, extra: EA.reasons(EA.audit(job())) }).status === 'COMPLETE', 'a fully supported plain roof adds no reasons');
  ok(JSON.stringify(EA.audit(j)) === JSON.stringify(res), 'deterministic: the same model gives the same audit');
  ok(Object.keys(schema.$defs.thresholds.properties).sort().join() === Object.keys(EA.T).sort().join(), 'the schema lists every threshold in evidence-audit.js');
}

// ---- the review panel and the PDF consume the auditor (source checks: they run in the browser)
{
  const review = fs.readFileSync(new URL('../review.js', import.meta.url), 'utf8'), pdf = fs.readFileSync(new URL('../roofpdf.js', import.meta.url), 'utf8'), html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  ok(html.indexOf('evidence-audit.js') > html.indexOf('roofmodel.js') && html.indexOf('evidence-audit.js') < html.indexOf('review.js'), 'the app loads evidence-audit.js after roofmodel.js and before review.js');
  ok(/reviewEvidenceClaims\(job\)\.reasons/.test(review) && !/reviewGeometryGate[\s\S]*EA\./.test(review.slice(review.indexOf('function reviewGeometryGate'), review.indexOf('function reviewExtraReasons'))), 'the report status lists the flags; the geometry gate does not read them');
  ok(/M\.evidenceFlags/.test(pdf) && /doc\.circle/.test(pdf), 'the PDF plan rings each flagged claim');
}
console.log(`evidence-audit-test: ${n} checks passed`);
