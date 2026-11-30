// node report.mjs results/a.jsonl [results/b.jsonl]  -> accuracy table (and A/B delta)
import fs from 'node:fs';
import { TYPES } from './score.mjs';

export function load(f) { return fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)); }
const med = (a) => { const s = a.slice().sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);

export function stats(rows) {
  const ok = rows.filter((r) => !r.skipped && !r.error);
  const s = { n: ok.length, errors: rows.filter((r) => r.error).length };
  s.areaMAPE = mean(ok.map((r) => Math.abs(r.areaErrPct)));
  s.areaWithin3 = ok.filter((r) => Math.abs(r.areaErrPct) <= 3).length / ok.length * 100;
  s.facetExact = ok.filter((r) => r.facetsEN === r.facetsGT).length / ok.length * 100;
  s.facetRatio = mean(ok.map((r) => r.facetsEN / r.facetsGT));
  s.predPitchOK = ok.filter((r) => Math.round(r.predGT) === r.predEN).length / ok.length * 100;
  s.pitchMatch = mean(ok.map((r) => r.pitchMatchPct));
  // per line type: portfolio total ratio and per-house absolute error (ft) where it matters
  s.types = {};
  for (const t of TYPES) {
    const g = ok.reduce((a, r) => a + r['gt_' + t], 0), e = ok.reduce((a, r) => a + r['en_' + t], 0);
    const ae = ok.map((r) => Math.abs(r['en_' + t] - r['gt_' + t]));
    const rel = ok.filter((r) => r['gt_' + t] > 10).map((r) => Math.abs(r['en_' + t] - r['gt_' + t]) / r['gt_' + t] * 100);
    s.types[t] = { gt: g, en: e, ratio: g ? e / g : null, meanAbsFt: mean(ae), medRelPct: rel.length ? med(rel) : null, within10: rel.length ? rel.filter((v) => v <= 10).length / rel.length * 100 : null };
  }
  // ridge+hip combined (what ridge cap is ordered from)
  const rh = ok.filter((r) => r.gt_ridge + r.gt_hip > 10).map((r) => Math.abs(r.en_ridge + r.en_hip - r.gt_ridge - r.gt_hip) / (r.gt_ridge + r.gt_hip) * 100);
  s.ridgeHipMedRel = med(rh); s.ridgeHipWithin10 = rh.filter((v) => v <= 10).length / rh.length * 100;
  const dr = ok.map((r) => Math.abs(r.en_eave + r.en_rake - r.gt_eave - r.gt_rake) / (r.gt_eave + r.gt_rake) * 100);
  s.dripMedRel = med(dr); s.dripWithin10 = dr.filter((v) => v <= 10).length / dr.length * 100;
  // composite: share of houses where area within 3%, eave/rake/ridge+hip/valley each within 10% (or 5 ft)
  const good = (r, ks) => { const g = ks.reduce((a, k) => a + r['gt_' + k], 0), e = ks.reduce((a, k) => a + r['en_' + k], 0); return Math.abs(e - g) <= Math.max(5, 0.1 * g); };
  s.reportGrade = ok.filter((r) => Math.abs(r.areaErrPct) <= 3 && good(r, ['eave']) && good(r, ['rake']) && good(r, ['ridge', 'hip']) && good(r, ['valley']) && good(r, ['step', 'wall'])).length / ok.length * 100;
  s.msMean = mean(ok.map((r) => r.ms));
  return s;
}

export function print(s, label = '') {
  const f = (v, d = 1) => (v == null || Number.isNaN(v) ? '-' : v.toFixed(d));
  console.log(`\n== ${label}  houses=${s.n} errors=${s.errors}  ${f(s.msMean, 0)} ms/house`);
  console.log(`area MAPE ${f(s.areaMAPE, 2)}%  within3% ${f(s.areaWithin3)}%  | facets exact ${f(s.facetExact)}% ratio ${f(s.facetRatio, 2)} | predominant pitch ok ${f(s.predPitchOK)}%  pitch-area match ${f(s.pitchMatch)}%`);
  console.log(`ridge+hip median err ${f(s.ridgeHipMedRel)}% within10 ${f(s.ridgeHipWithin10)}% | drip(eave+rake) median ${f(s.dripMedRel)}% within10 ${f(s.dripWithin10)}% | REPORT-GRADE houses ${f(s.reportGrade)}%`);
  console.log('type         GT ft     EN ft   ratio  meanAbsFt  medRel%  within10%');
  for (const [t, v] of Object.entries(s.types)) console.log(`${t.padEnd(12)}${f(v.gt, 0).padStart(8)}${f(v.en, 0).padStart(10)}${f(v.ratio, 2).padStart(8)}${f(v.meanAbsFt).padStart(11)}${f(v.medRelPct).padStart(9)}${f(v.within10).padStart(11)}`);
}

// Synthetic roof categories (opt-in: node report.mjs --by-category a.jsonl). A house can be in several.
//   tree: a tree over the roof (mask kept); canopy: a tree that cuts the building mask; multi-level: wings at more than one
//   eave height; multi-wing: more than one wing; detached: a separate building (synth.mjs does not generate one yet);
//   hard: the noisier, blurrier rendering; plain: none of these.
export const SYNTH_CATEGORIES = ['plain', 'tree', 'canopy', 'multi-level', 'multi-wing', 'detached', 'hard'];
export function synthCategories(r) {
  const cl = (r.meta && r.meta.clutter) || [], c = [];
  if (cl.includes('tree')) c.push('tree');
  if (cl.includes('tree-cut')) c.push('canopy');
  if ((r.levels || 1) > 1) c.push('multi-level');
  if ((r.wings || 1) > 1) c.push('multi-wing');
  if (r.detached) c.push('detached');
  if (r.meta && r.meta.hard) c.push('hard');
  return c.length ? c : ['plain'];
}
export function byCategory(rows) {
  const out = {};
  for (const k of SYNTH_CATEGORIES) { const rs = rows.filter((r) => !r.skipped && synthCategories(r).includes(k)); out[k] = rs.length ? stats(rs) : null; }
  return out;
}
export function printCategories(cats, label = '') {
  const f = (v, d = 1) => (v == null || Number.isNaN(v) ? '-' : v.toFixed(d));
  console.log(`\n== ${label} by category (a house can be in several)`);
  console.log('category      houses errors  areaMAPE% within3%  facetExact% pitchOK%  ridgeHipW10%  reportGrade%');
  for (const [k, s] of Object.entries(cats)) {
    if (!s) { console.log(`${k.padEnd(14)}${'0'.padStart(6)}  (none in this run${k === 'detached' ? ': synth.mjs does not generate detached buildings' : ''})`); continue; }
    console.log(`${k.padEnd(14)}${String(s.n).padStart(6)}${String(s.errors).padStart(7)}${f(s.areaMAPE, 2).padStart(10)}${f(s.areaWithin3).padStart(9)}${f(s.facetExact).padStart(13)}${f(s.predPitchOK).padStart(9)}${f(s.ridgeHipWithin10).padStart(14)}${f(s.reportGrade).padStart(14)}`);
  }
}

if (process.argv[1].endsWith('report.mjs')) {
  const byCat = process.argv.includes('--by-category');
  for (const f of process.argv.slice(2).filter((a) => a !== '--by-category')) { const rows = load(f); print(stats(rows), f); if (byCat) printCategories(byCategory(rows), f); }
}
