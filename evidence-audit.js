'use strict';
/* evidence-audit.js - the evidence auditor: for each claim the sketch makes about a roof, is there visible support for it?
 *
 * A narrow, deterministic check. It never proposes geometry, never votes on an outline and never fills a gap with a typical
 * value. It reads the traced model (facets, lines, the fitted planes, the canopy polygons and hidden zones the tracer already
 * computed) and returns one record per claim:
 *
 *   { kind, claim, subject, verdict: 'supported' | 'unsupported' | 'contradicted', evidence: [{ check, value, limit, unit, pass }],
 *     location: { lat, lng }, weight, unit }
 *
 * Claim kinds (docs/EVIDENCE_AUDIT_CONTRACT.md has the full rules and the JSON schema):
 *   boundary      an eave or rake line is a visible roof edge (not canopy over it)
 *   pitch         a facet's fitted pitch has a plane behind it (enough height pixels, a tight fit, most of the facet seen)
 *   line-type     a ridge / hip / valley / eave / rake / step / wall / transition has the height change that type implies
 *   area-in-total area counted in the total was seen (not inferred under canopy, not an unresolved plane, not a hidden zone)
 *   manual-value  a pitch typed in by hand (or the job default) or a line pitch override has a recorded source
 *
 * Effect on the report: flag, never block. Claims that are not supported are listed as REVIEW REQUIRED reasons and marked
 * on the plan; they never stop an export and never change a printed quantity.
 *
 * Why a separate file and not more of RM.auditEvidence: auditEvidence checks provenance records (who recorded a quantity, from
 * what source, bound to which revision). This file checks what the traced data itself shows, so it needs the planes and the
 * canopy geometry; it reuses roofmodel.js for all coordinate and measurement math and does not repeat its rules (the
 * canopy/shadow basis text rule, stale evidence, the plane-height conflict check and the shared-edge audit stay there).
 */
var EA = (function () {
  const RMX = typeof RM !== 'undefined' ? RM : (typeof require === 'function' ? require('./roofmodel.js') : null);
  const VERSION = 1;
  // Every threshold in one place. Chosen before the reference comparison, from the data's resolution; see the contract file.
  const T = {
    pxM2: 0.01,              // the trace grid: 10 cm height-model pixels
    canopyMinFt: 2,          // boundary: at least this much of the line under canopy ...
    canopyShare: 0.3,        // ... and at least this share of its length -> unsupported (same rule the tracer uses for "inferred")
    canopyContradictShare: 0.6, // a line recorded as measured with this share deep inside a canopy polygon -> contradicted
    canopyInsetM: 0.3,       // a sample counts as under canopy only this far inside the canopy outline (outlines are smoothed)
    canopyOverRoofOnly: true,// retune 1 (the only one): only canopy recorded over the roof hides an edge; a tree beside the
                             // house touches the eave line in plan without hiding it (v1 counted both and did not separate)
    fitMinPx: 200,           // pitch: height pixels behind the plane (2 m2); Google's DSM rounds each crease over ~0.5 m
    fitMaxRmsM: 0.10,        // pitch: heights scatter about the plane by at most this (twice the DSM's ~5 cm noise)
    minMeasuredShare: 0.5,   // pitch: at least half of the facet has height data (not under canopy)
    awaySlopeMin: 0.05,      // line type: rise (m per m) moving off the line into a plane that counts as a height change
    flatSlope: 0.08,         // a plane flatter than about 1/12 has no up or down
    rakeAlongShare: 0.5,     // rake: at least this share of the plane's slope runs along the line
    eaveAlongMax: 0.7,       // eave: more than this share of the slope along the line -> it is a sloped edge, not an eave
    stepMinM: 0.3,           // step / wall: the two planes differ by at least this at the line ...
    stepNoneM: 0.1,          // ... below this they meet: no height break
    transitionMaxM: 0.15,    // transition: the two planes meet at the line (within this) and change slope
    ownerSnapM: 0.3,         // a hand-drawn line's owners: facets whose outline lies this close to the line
    handPitchContradict: 1.5,// manual pitch differs from a fitted plane still on the facet by more than this (in /12)
    inferredShare: 0.10,     // area: an inferred part at least this share of the facet ...
    inferredMinSqft: 20,     // ... and at least this many sq ft is counted without being seen
    zoneCountedShare: 0.25,  // a hidden zone covered this much by counted facets is counted in a total
    zoneCountedMinSqft: 10,
    material: 0.05,          // a roof-level flag: unsupported claims carry at least 5% of that quantity (area or length)
  };
  const SQFT = 10.7639104, FT = 3.28084;
  const FLAG = (c) => c.verdict !== 'supported';
  // What the report shows, decided by bench/evidence-eval.mjs on the development roofs (docs/EVIDENCE_AUDIT_CONTRACT.md):
  // every claim stays in the audit output; only these kinds and verdicts become REVIEW REQUIRED reasons and plan marks.
  const SHOW = {
    'line-type': ['unsupported', 'contradicted'],      // separates worse roofs (real and synthetic)
    pitch: ['unsupported', 'contradicted'],            // weaker on real roofs, strong on synthetic: kept, stated as weak
    'area-in-total': ['contradicted'],                 // a hidden zone counted in a total; inferred area is the existing "estimate" reason
    'manual-value': ['unsupported', 'contradicted'],   // not exercised by traced roofs (no hand values): kept as a rule
    boundary: [],                                      // did not separate, before or after its one retune: listed, not shown
  };
  const shown = (c) => (SHOW[c.kind] || []).includes(c.verdict);

  // ---- geometry helpers in metres, east/north of the trace reference (where the fitted planes live)
  function frameOf(job) {
    const tr = job.trace || {};
    const r = tr.ref && Number.isFinite(tr.ref.kx) && Number.isFinite(tr.ref.ky) ? tr.ref : null;
    if (r) return { planes: true, xy: (p) => [(p.lng - r.lng) * r.kx, (p.lat - r.lat) * r.ky], ll: (q) => ({ lat: r.lat + q[1] / r.ky, lng: r.lng + q[0] / r.kx }) };
    const paths = [...(job.facets || []).map((f) => f.path || []), ...(job.edges || job.lines || []).map((e) => e.path || [])];
    const fr = RMX.frame(paths.filter((p) => p.length)); if (!fr) return null;
    return { planes: false, xy: fr.xy, ll: fr.ll };
  }
  const inside = (p, r) => { let yes = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) yes = !yes; return yes; };
  const ringDist = (p, r) => { let d = Infinity; for (let k = 0; k < r.length; k++) d = Math.min(d, RMX.pointSeg(p, r[k], r[(k + 1) % r.length])); return d; };
  const lenM = (q) => { let s = 0; for (let i = 1; i < q.length; i++) s += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); return s; };
  // points every `step` metres along a polyline, each with the unit direction of its segment
  function samples(q, step) {
    const out = [];
    for (let i = 1; i < q.length; i++) {
      const a = q[i - 1], b = q[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) continue;
      const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = Math.max(1, Math.ceil(L / step));
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; out.push({ p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], u, w: L / n }); }
    }
    return out;
  }
  function midpoint(q) { const L = lenM(q); let acc = 0; for (let i = 1; i < q.length; i++) { const s = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); if (acc + s >= L / 2 && s > 0) { const t = (L / 2 - acc) / s; return [q[i - 1][0] + (q[i][0] - q[i - 1][0]) * t, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * t]; } acc += s; } return q[0]; }
  const centroid = (r) => { let x = 0, y = 0; for (const p of r) { x += p[0]; y += p[1]; } return [x / r.length, y / r.length]; };
  const planeZ = (pl, p) => pl[0] * p[0] + pl[1] * p[1] + pl[2];
  const ev = (check, value, limit, unit, pass) => ({ check, value: value == null || !Number.isFinite(value) ? value : Math.round(value * 1000) / 1000, limit, unit, pass });
  const recorded = (item, quantity, job) => {
    const e = item.measurementEvidence && item.measurementEvidence[quantity];
    if (!e || e.status !== 'measured' || !String(e.source || '').trim() || !String(e.basis || '').trim() || !/^\d{4}-\d{2}-\d{2}$/.test(String(e.date || ''))) return null;
    if (e.revision && RMX.evidenceRevision && e.revision !== RMX.evidenceRevision(item, quantity, job)) return null;   // stale: RM.auditEvidence reports it
    return e;
  };

  // which side of the line a facet lies on, from probes into it along the normal (majority over the samples)
  function sideOf(S, ring) {
    let vote = 0;
    for (const s of S) { const n = [-s.u[1], s.u[0]]; for (const d of [1.0, 0.6, 0.3]) { const a = inside([s.p[0] + n[0] * d, s.p[1] + n[1] * d], ring), b = inside([s.p[0] - n[0] * d, s.p[1] - n[1] * d], ring); if (a !== b) { vote += a ? 1 : -1; break; } } }
    if (vote) return Math.sign(vote);
    const c = centroid(ring), s = S[Math.floor(S.length / 2)]; const n = [-s.u[1], s.u[0]];
    return Math.sign((c[0] - s.p[0]) * n[0] + (c[1] - s.p[1]) * n[1]) || 1;
  }
  // rise per metre moving off the line into the facet (positive: the roof goes up away from the line), and along it
  function slopes(S, F) {
    const side = sideOf(S, F.ring); let away = 0, along = 0, w = 0;
    for (const s of S) { const n = [-s.u[1], s.u[0]]; away += side * (F.plane[0] * n[0] + F.plane[1] * n[1]) * s.w; along += Math.abs(F.plane[0] * s.u[0] + F.plane[1] * s.u[1]) * s.w; w += s.w; }
    return { away: away / w, along: along / w, grad: Math.hypot(F.plane[0], F.plane[1]) };
  }

  function audit(job, opt) {
    const o = Object.assign({}, opt || {});
    const fr = frameOf(job); const claims = [];
    if (!fr) return { version: VERSION, thresholds: T, claims, flagged: [], summary: {} };
    const tr = job.trace || {}; const ob = tr.obstruction || null;
    const facets = (job.facets || []).map((f, i) => ({ f, i, id: f.modelId || f.id || f.name || 'F' + (i + 1), name: f.name || 'F' + (i + 1), ring: (f.path || []).map(fr.xy), plane: fr.planes && Array.isArray(f.plane) && f.plane.every(Number.isFinite) ? f.plane : null }))
      .filter((F) => !F.f.omit && F.ring.length >= 3);
    const byName = new Map(facets.map((F) => [F.name, F]));
    const counted = facets.filter((F) => !F.f.excluded);
    const trees = ob && Array.isArray(ob.trees) ? ob.trees.filter((t) => t.path && t.path.length >= 3).map((t) => ({ kind: t.kind, ring: t.path.map(fr.xy) })) : [];
    const add = (c) => { claims.push(c); return c; };
    const at = (q) => fr.ll(q);

    // ---- facets: pitch, manual pitch, area in the total
    for (const F of counted) {
      const f = F.f; let m; try { m = RMX.facetMeasure(f); } catch (_) { continue; }
      const loc = at(centroid(F.ring)); const inferred = Math.max(0, Math.min(m.sloped, +f.inferredSqft || 0)); const seenShare = m.sloped > 0 ? 1 - inferred / m.sloped : 0;
      const status = RMX.statusOf(f);
      if (f.slope != null && Number.isFinite(+f.slope)) {
        const px = Number.isFinite(+f.fitPx) && f.fitPx > 0 ? +f.fitPx : (m.plan / SQFT) * seenShare / T.pxM2;
        const e = [ev('fit-pixels', px, T.fitMinPx, 'px', px >= T.fitMinPx), ev('fit-rms', f.rms == null ? null : +f.rms, T.fitMaxRmsM, 'm', f.rms != null && +f.rms <= T.fitMaxRmsM), ev('share-with-height-data', seenShare, T.minMeasuredShare, 'share', seenShare >= T.minMeasuredShare)];
        if (!Number.isFinite(+f.fitPx)) e[0].note = 'estimated from the seen plan area at the 10 cm trace grid';
        add({ kind: 'pitch', claim: `${F.name} pitch ${(+f.slope * 12).toFixed(1)}/12 from a fitted plane`, subject: F.id, verdict: e.every((x) => x.pass) ? 'supported' : 'unsupported', evidence: e, location: loc, weight: m.sloped, unit: 'sq ft' });
      } else if (!f.pitchUnknown) {
        // a pitch typed in by hand, the job default, or a pitch from a source document
        const rec = recorded(f, 'pitch', job); const e = [ev('recorded-source', rec ? 1 : 0, 1, 'record', !!rec)];
        if (f.reportedPitch != null && job.source && job.source.kind && job.source.kind !== 'illustrative') e.push(ev('source-document', 1, 1, 'document', true));
        if (f.verify && f.verify.source === 'assumed') e.push(ev('job-default-pitch', 1, 0, 'flag', false));
        let verdict = e.some((x) => x.pass) && !e.some((x) => x.check === 'job-default-pitch') ? 'supported' : 'unsupported';
        if (F.plane) { const fit = Math.hypot(F.plane[0], F.plane[1]) * 12, d = Math.abs((+f.pitch || 0) - fit); e.push(ev('differs-from-fitted-plane', d, T.handPitchContradict, '/12', d <= T.handPitchContradict)); if (d > T.handPitchContradict) verdict = 'contradicted'; }
        add({ kind: 'manual-value', claim: `${F.name} pitch ${f.pitch}/12 entered by hand`, subject: F.id, verdict, evidence: e, location: loc, weight: m.sloped, unit: 'sq ft' });
      }
      // area counted in the total
      {
        const e = [ev('status', status === 'unresolved' ? 0 : 1, 1, status, status !== 'unresolved')];
        const second = [4, 6].includes(+f.evidenceKind) || !!f.confirmedBy;
        const share = m.sloped > 0 ? inferred / m.sloped : 0;
        const big = inferred >= T.inferredMinSqft && share >= T.inferredShare;
        e.push(ev('inferred-share', share, T.inferredShare, 'share', !big || second), ev('inferred-sqft', inferred, T.inferredMinSqft, 'sq ft', !big || second));
        if (big && second) e.push(ev('second-source', 1, 1, f.evidenceKind === 6 ? 'second dataset' : 'reviewer record of another image', true));
        add({ kind: 'area-in-total', claim: `${F.name} ${Math.round(m.sloped)} sq ft counted in the total`, subject: F.id, verdict: e.every((x) => x.pass) ? 'supported' : 'unsupported', evidence: e, location: loc, weight: status === 'unresolved' ? m.sloped : big && !second ? inferred : m.sloped, unit: 'sq ft' });
      }
    }
    // hidden zones are in no total; a counted facet that covers one counts roof nothing visible shows
    for (const z of tr.hiddenZones || []) {
      if (!z.path || z.path.length < 3) continue; const r = z.path.map(fr.xy); const cell = 0.25; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of r) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      let nz = 0, nc = 0;
      for (let y = y0 + cell / 2; y < y1; y += cell) for (let x = x0 + cell / 2; x < x1; x += cell) { if (!inside([x, y], r)) continue; nz++; if (counted.some((F) => inside([x, y], F.ring))) nc++; }
      if (!nz) continue;
      const sq = nc * cell * cell * SQFT, share = nc / nz; const hit = sq >= T.zoneCountedMinSqft && share >= T.zoneCountedShare;
      const accepted = (job.acceptedHidden || []).some((a) => a.zone === z.id && String(a.source || '').trim());
      const e = [ev('zone-covered-share', share, T.zoneCountedShare, 'share', !hit), ev('zone-covered-sqft', sq, T.zoneCountedMinSqft, 'sq ft', !hit)];
      if (hit && accepted) e.push(ev('reviewer-record', 1, 1, 'record', true));
      add({ kind: 'area-in-total', claim: `hidden zone ${z.id} is in no total`, subject: z.id, verdict: !hit || accepted ? 'supported' : 'contradicted', evidence: e, location: at(centroid(r)), weight: sq, unit: 'sq ft' });
    }

    // ---- lines: boundary under canopy, type support, manual pitch override
    const lines = (job.edges || job.lines || []).map((e, i) => ({ e, i, id: e.modelId || e.id || e.ref || 'L' + (i + 1), q: (e.path || []).map(fr.xy) })).filter((L) => !L.e.omit && L.q.length >= 2 && lenM(L.q) > 0.05);
    for (const L of lines) {
      const e = L.e, type = e.type; if (['obstruction', 'unspecified', 'parapet'].includes(type)) continue;
      const S = samples(L.q, 0.25); const loc = at(midpoint(L.q)); const planFt = lenM(L.q) * FT; const factor = Number.isFinite(+e.factor) && e.factor > 0 ? +e.factor : 1; const trueFt = planFt * factor;
      const label = `${L.id} ${type}`;
      // boundary: an eave or rake must be a visible edge, not canopy lying over where the edge might be
      if (type === 'eave' || type === 'rake') {
        let deep = 0, deepOverlap = 0;
        for (const s of S) { const hit = trees.filter((t) => (!T.canopyOverRoofOnly || t.kind === 'overlap') && inside(s.p, t.ring) && ringDist(s.p, t.ring) >= T.canopyInsetM); if (hit.length) { deep += s.w; if (hit.some((t) => t.kind === 'overlap')) deepOverlap += s.w; } }
        const geomFt = deep * FT * factor, engineFt = Math.max(0, +e.obscuredFt || 0); const canopyFt = Math.max(geomFt, engineFt); const share = trueFt > 0 ? canopyFt / trueFt : 0;
        const big = canopyFt >= T.canopyMinFt && share >= T.canopyShare;
        const ev1 = [ev('canopy-length', canopyFt, T.canopyMinFt, 'ft', !big), ev('canopy-share', share, T.canopyShare, 'share', !big), ev('engine-obscured-length', engineFt, null, 'ft', true), ev('inside-canopy-outline-length', geomFt, null, 'ft', true)];
        const measured = RMX.statusOf(e) === 'measured'; const deepShare = trueFt > 0 ? deepOverlap * FT * factor / trueFt : 0;
        let verdict = big ? 'unsupported' : 'supported';
        if (measured && deepShare >= T.canopyContradictShare) { verdict = 'contradicted'; ev1.push(ev('measured-but-inside-canopy-share', deepShare, T.canopyContradictShare, 'share', false)); }
        if (e.confirmedBy && verdict === 'unsupported') { ev1.push(ev('second-source', 1, 1, 'second dataset', true)); verdict = 'supported'; }
        add({ kind: 'boundary', claim: `${label} is a visible roof edge`, subject: L.id, verdict, evidence: ev1, location: loc, weight: trueFt, unit: 'ft' });
      }
      // type: the height change across the line that its type implies, from the fitted planes on each side
      {
        let owners = (Array.isArray(e.facets) ? e.facets : []).map((n) => byName.get(n)).filter(Boolean);
        if (!owners.length) owners = counted.filter((F) => S.filter((_, k) => k % Math.max(1, Math.floor(S.length / 5)) === 0).every((s) => ringDist(s.p, F.ring) <= T.ownerSnapM));
        const P = owners.filter((F) => F.plane);
        const evs = [ev('planes-beside-line', P.length, ['ridge', 'hip', 'valley', 'step', 'wall', 'transition'].includes(type) ? 2 : 1, 'planes', true)];
        let verdict = 'unsupported';
        const need2 = ['ridge', 'hip', 'valley', 'step', 'wall', 'transition'].includes(type);
        if (!P.length || (need2 && P.length < 2)) evs[0].pass = false;
        else if (type === 'ridge' || type === 'hip' || type === 'valley') {
          const s = P.map((F) => slopes(S, F).away); const sign = type === 'valley' ? 1 : -1;
          s.forEach((v, k) => evs.push(ev(`${P[k].name}-rise-away-from-line`, v, sign * T.awaySlopeMin, 'm/m', sign * v >= T.awaySlopeMin)));
          verdict = s.every((v) => sign * v >= T.awaySlopeMin) ? 'supported' : s.some((v) => -sign * v >= T.awaySlopeMin) ? 'contradicted' : 'unsupported';
        } else if (type === 'eave' || type === 'rake') {
          // the roof this edge bounds: the highest plane at the line (an upper roof's edge over a lower roof)
          const z = P.map((F) => S.reduce((a, s) => a + planeZ(F.plane, s.p), 0) / S.length); const F = P[z.indexOf(Math.max(...z))]; const g = slopes(S, F);
          evs.push(ev('plane-slope', g.grad, T.flatSlope, 'm/m', true), ev('rise-away-from-line', g.away, T.awaySlopeMin, 'm/m', true), ev('rise-along-line', g.along, null, 'm/m', true));
          if (type === 'eave') {
            if (g.grad < T.flatSlope) { verdict = 'supported'; evs.push(ev('level-edge-of-flat-plane', 1, 1, 'flag', true)); }
            else if (g.away <= -T.awaySlopeMin || g.along > T.eaveAlongMax * g.grad) verdict = 'contradicted';
            else verdict = g.away >= T.awaySlopeMin ? 'supported' : 'unsupported';
          } else {
            if (g.grad < T.flatSlope) verdict = 'unsupported';
            else if (g.along >= T.rakeAlongShare * g.grad) verdict = 'supported';
            else verdict = g.along < 0.25 * g.grad ? 'contradicted' : 'unsupported';
          }
          evs[2].pass = verdict === 'supported'; evs[3].pass = verdict === 'supported';
        } else {
          // step / wall / transition: compare the two planes' heights on the line
          const pr = P.slice(0, 2); const dz = S.map((s) => Math.abs(planeZ(pr[0].plane, s.p) - planeZ(pr[1].plane, s.p))).sort((a, b) => a - b); const med = dz[Math.floor(dz.length / 2)];
          if (type === 'transition') { const dg = Math.hypot(pr[0].plane[0] - pr[1].plane[0], pr[0].plane[1] - pr[1].plane[1]);
            evs.push(ev('height-step-at-line', med, T.transitionMaxM, 'm', med <= T.transitionMaxM), ev('slope-change', dg, T.awaySlopeMin, 'm/m', dg >= T.awaySlopeMin));
            verdict = med <= T.transitionMaxM && dg >= T.awaySlopeMin ? 'supported' : med >= T.stepMinM ? 'contradicted' : 'unsupported'; }
          else { evs.push(ev('height-step-at-line', med, T.stepMinM, 'm', med >= T.stepMinM)); verdict = med >= T.stepMinM ? 'supported' : med < T.stepNoneM ? 'contradicted' : 'unsupported'; }
        }
        add({ kind: 'line-type', claim: `${L.id} is ${/^[aeiou]/.test(type) ? 'an' : 'a'} ${type}`, subject: L.id, verdict, evidence: evs, location: loc, weight: trueFt, unit: 'ft' });
      }
      // a pitch typed onto a line overrides its plane slope: it needs a source
      if (e.pitch != null) { const rec = recorded(e, 'length', job);
        add({ kind: 'manual-value', claim: `${label} length uses a pitch ${e.pitch}/12 entered by hand`, subject: L.id, verdict: rec ? 'supported' : 'unsupported', evidence: [ev('recorded-source', rec ? 1 : 0, 1, 'record', !!rec)], location: loc, weight: trueFt, unit: 'ft' }); }
    }
    const flagged = claims.filter(FLAG);
    return { version: VERSION, thresholds: T, claims, flagged, summary: summarize(claims), roofFlags: roofFlags(claims) };
  }

  function summarize(claims) {
    const s = {}; for (const c of claims) { const k = s[c.kind] || (s[c.kind] = { supported: 0, unsupported: 0, contradicted: 0 }); k[c.verdict]++; } return s;
  }
  // roof-level flags: a kind is flagged when its non-supported claims carry at least T.material of that kind's quantity
  // (any contradicted area claim flags: a hidden zone in a total is wrong at any size). `shownFlagged` applies SHOW.
  function roofFlags(claims) {
    const out = {};
    for (const kind of ['boundary', 'pitch', 'line-type', 'area-in-total', 'manual-value']) {
      const cs = claims.filter((c) => c.kind === kind); if (!cs.length) { out[kind] = { flagged: false, shownFlagged: false, share: 0, claims: 0 }; continue; }
      const tot = cs.reduce((a, c) => a + (c.weight || 0), 0), w = (sel) => cs.filter(sel).reduce((a, c) => a + (c.weight || 0), 0);
      const share = tot > 0 ? w(FLAG) / tot : 0, shownShare = tot > 0 ? w(shown) / tot : 0, hard = (sel) => kind === 'area-in-total' && cs.some((c) => c.verdict === 'contradicted' && sel(c));
      out[kind] = { flagged: share >= T.material || hard(FLAG), shownFlagged: shownShare >= T.material || hard(shown), share, claims: cs.filter(FLAG).length };
    }
    return out;
  }

  const NEEDS = {
    boundary: 'An image of another date without the canopy, a second dataset, or a site measurement of this edge.',
    pitch: 'A plane fitted to more of this facet (another dataset or a clearer image), or a pitch reading on site.',
    'line-type': 'Check the height change across the line in the 3D view or on site, then retype or redraw the line.',
    'area-in-total': 'Confirm that part on imagery without canopy or on site, or take it out of the total.',
    'manual-value': 'Record where the value came from (site measurement or a dated report), or let the trace fit it.',
  };
  const TITLE = { boundary: 'Edge under canopy', pitch: 'Pitch without a supporting plane', 'line-type': 'Line type without the height change', 'area-in-total': 'Area counted without being seen', 'manual-value': 'Value entered by hand without a source' };
  const brief = (c) => c.evidence.filter((x) => !x.pass).map((x) => `${x.check.replace(/-/g, ' ')} ${typeof x.value === 'number' ? +x.value.toFixed(2) : x.value}${x.unit && x.unit !== 'flag' ? ' ' + x.unit : ''}${x.limit != null ? ' (limit ' + x.limit + ')' : ''}`).join(', ');
  // REVIEW REQUIRED reasons, in the shape RM.reportStatus and the PDF's review items already use (id + quantity group them
  // and key them to the plan). They never block an export.
  // Only shown kinds and verdicts, and only where that kind is material on this roof (roofFlags.shownFlagged).
  function reasons(result, opt) {
    const all = opt && opt.all; const rf = (result && result.roofFlags) || {};
    return (result && result.flagged || []).filter((c) => all || (shown(c) && rf[c.kind] && rf[c.kind].shownFlagged)).map((c) => ({ code: 'evidence-' + c.verdict, id: c.subject, quantity: c.kind, text: `Evidence audit (${TITLE[c.kind]}): "${c.claim}" is ${c.verdict}${brief(c) ? ': ' + brief(c) : ''}.`, needs: NEEDS[c.kind], at: c.location, claim: c }));
  }
  return { VERSION, T, SHOW, audit, reasons, summarize, roofFlags, NEEDS, TITLE, isFlag: FLAG, isShown: shown };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = EA;
