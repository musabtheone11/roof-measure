// Tests for the evaluation set: tagging rules, neighbourhood split, holdout guard (including the lab's packet builder at the
// commit the lab workflows pin), and the synthetic categories in report.mjs. Made-up data only.
//   node bench/eval/eval-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as R from './rules.mjs';
import { assertAgentReadable, isHoldoutPath } from './guard.mjs';
import { synthCategories, byCategory } from '../report.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '..', '..');
let passed = 0; const t = (name, fn) => { fn(); passed++; console.log('ok  ', name); };

// ---------- roof type
t('roof type: low-slope from flat share or pitch, complex from facets, gable/hip/mixed from hip share', () => {
  assert.equal(R.roofType({ facets: 6, flatSqft: 800, areaSqft: 3000, pitch: 5, ridgeFt: 50, hipFt: 0 }).value, 'low-slope');
  assert.equal(R.roofType({ facets: 6, flatSqft: 100, areaSqft: 3000, pitch: 2, ridgeFt: 50, hipFt: 0 }).value, 'low-slope');
  assert.equal(R.roofType({ facets: 15, pitch: 6, ridgeFt: 50, hipFt: 0 }).value, 'complex');
  assert.equal(R.roofType({ facets: 14, pitch: 6, ridgeFt: 90, hipFt: 10 }).value, 'gable');   // h = 0.10
  assert.equal(R.roofType({ facets: 4, pitch: 6, ridgeFt: 20, hipFt: 80 }).value, 'hip');      // h = 0.80
  assert.equal(R.roofType({ facets: 8, pitch: 6, ridgeFt: 50, hipFt: 50 }).value, 'mixed');    // h = 0.50
  assert.equal(R.roofType({ facets: 8, pitch: 6, ridgeFt: 85, hipFt: 15 }).value, 'mixed');    // h = 0.15 is not < 0.15
});
t('roof type: rake share when the report prints no ridge/hip split; unknown when nothing is printed', () => {
  assert.equal(R.roofType({ facets: 6, pitch: 6, eaveFt: 200, rakeFt: 10 }).value, 'hip');
  assert.equal(R.roofType({ facets: 6, pitch: 6, eaveFt: 100, rakeFt: 80 }).value, 'gable');
  assert.equal(R.roofType({ facets: 6, pitch: 6, eaveFt: 150, rakeFt: 50 }).value, 'mixed');
  const u = R.roofType({}); assert.equal(u.value, 'unknown'); assert.ok(u.rule.length > 0);
  assert.equal(R.roofType({ ridgeFt: 0, hipFt: 0 }).value, 'unknown');
});
t('pitch band edges: 4/12 is low, 8/12 is steep', () => {
  assert.equal(R.pitchBand(4).value, 'low'); assert.equal(R.pitchBand(5).value, 'mid'); assert.equal(R.pitchBand(7).value, 'mid');
  assert.equal(R.pitchBand(8).value, 'steep'); assert.equal(R.pitchBand(null).value, 'unknown');
});
t('difficult edges: facets >= 15 or mask vs reference off by more than 20%', () => {
  assert.equal(R.difficultEdges({ facets: 15 }).value, 'difficult');
  // 2000 sq ft plan at 12/12 -> 2828 sloped; reference 2828 -> agrees
  assert.equal(R.difficultEdges({ facets: 8, refMainSqft: 2828, pitch: 12, maskFootprintSqft: 2000 }).value, 'normal');
  assert.equal(R.difficultEdges({ facets: 8, refMainSqft: 2000, pitch: 12, maskFootprintSqft: 2000 }).value, 'difficult');   // +41%
  assert.equal(R.difficultEdges({}).value, 'unknown');
});
t('detached: reference structures, or an outbuilding-sized mask component within 30 m', () => {
  assert.equal(R.detached({ refStructures: 2, others: [], mainFootprintSqft: 2000 }).value, 'detached');
  assert.equal(R.detached({ refStructures: 1, others: [{ areaSqft: 300, gapM: 12 }], mainFootprintSqft: 2000 }).value, 'detached');
  assert.equal(R.detached({ refStructures: 1, others: [{ areaSqft: 300, gapM: 31 }], mainFootprintSqft: 2000 }).value, 'single');   // too far
  assert.equal(R.detached({ refStructures: 1, others: [{ areaSqft: 100, gapM: 5 }], mainFootprintSqft: 2000 }).value, 'single');    // too small
  assert.equal(R.detached({ refStructures: 1, others: [{ areaSqft: 1900, gapM: 5 }], mainFootprintSqft: 2000 }).value, 'single');   // a neighbour's house
  assert.equal(R.detached({ refStructures: 1, others: [{ areaSqft: 700, gapM: 5 }], mainFootprintSqft: 1200 }).value, 'single');    // over half the main
});
t('tree, shadow and imagery bands', () => {
  assert.equal(R.treeCover(15.9).value, 'clear'); assert.equal(R.treeCover(16).value, 'partial'); assert.equal(R.treeCover(34).value, 'heavy'); assert.equal(R.treeCover(null).value, 'unknown');
  assert.equal(R.shadow(9.9).value, 'light'); assert.equal(R.shadow(10).value, 'strong');
  const im = R.imagery({ date: '2016-05-09', quality: 'HIGH' }); assert.equal(im.year.value, '2012-2016'); assert.equal(im.quality.value, 'HIGH');
  assert.equal(R.imagery({ date: '2019-04-15' }).year.value, '2017-2020'); assert.equal(R.imagery({ date: '2023-01-01' }).year.value, '2021+');
});

// ---------- raster statistics on a made-up 60 x 60 scene (0.1 m pixels)
t('raster stats: main building, canopy beside it, shadow, outbuilding gap', () => {
  const w = 120, h = 120, N = w * h, mask = new Uint8Array(N), dsm = new Float32Array(N).fill(10), rgb = [new Uint8Array(N).fill(120), new Uint8Array(N).fill(120), new Uint8Array(N).fill(120)];
  const box = (x0, y0, x1, y1, f) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) f(y * w + x); };
  box(20, 20, 80, 80, (i) => { mask[i] = 1; dsm[i] = 15; });                  // main roof 6 x 6 m
  box(20, 20, 80, 26, (i) => { rgb[0][i] = 30; rgb[1][i] = 30; rgb[2][i] = 30; });   // 10% of the roof in deep shadow
  box(80, 20, 110, 80, (i) => { dsm[i] = 18; });                                // tall canopy beside the east wall (3 m strip)
  box(101, 40, 120, 75, (i) => { mask[i] = 1; dsm[i] = 13; });                // 1.9 x 3.5 m shed, 2.1 m east of the wall
  const s = R.rasterStats({ mask, dsm, rgb, w, h, pxM: 0.1, centre: [50, 50] });
  assert.ok(Math.abs(s.mainFootprintSqft - 36 * 10.7639104) < 0.01);
  assert.ok(s.treeCoverPct > 20 && s.treeCoverPct < 30, 'east side of the 3 m ring is canopy: ' + s.treeCoverPct);
  assert.ok(Math.abs(s.shadowPct - 10) < 0.01);
  assert.equal(s.others.length, 1); assert.ok(Math.abs(s.others[0].gapM - 2.1) < 0.15, 'gap ' + s.others[0].gapM);
});

// ---------- review status, disagreement
t('review status and reference disagreement', () => {
  const sets = { readerFiles: new Set(['r1']), spotFiles: new Set(['s1']), handFiles: new Set() };
  assert.equal(R.reviewStatus({ src: 'drive', ...sets }), 'hand-transcribed');
  assert.equal(R.reviewStatus({ src: 'email', file: 'r1', ...sets }), 'reader-read');
  assert.equal(R.reviewStatus({ src: 'email-reviewed', file: 'x', ...sets }), 'reader-read');
  assert.equal(R.reviewStatus({ src: 'email', file: 's1', ...sets }), 'script-read + spot-checked');
  assert.equal(R.reviewStatus({ src: 'email', file: 'z', ...sets }), 'script-read');
  assert.equal(R.referencesDisagree({ reports: [{ areaSqft: 3000 }], sketches: [3140] }).disagree, false);   // 4.7%
  assert.equal(R.referencesDisagree({ reports: [{ areaSqft: 3000 }], sketches: [3200] }).disagree, true);    // 6.7%
  assert.equal(R.referencesDisagree({ reports: [{ areaSqft: 3000 }, { areaSqft: 3100 }], sketches: [] }).disagree, true);   // 3.3%
  assert.equal(R.referencesDisagree({ reports: [{ areaSqft: 3000 }, { areaSqft: 3080 }], sketches: [] }).disagree, false);
});

// ---------- neighbourhood groups and split
const deg = (m) => m / 111320;
t('neighbourhood groups: same zip within 700 m, chained; other zip never joins', () => {
  const cases = [{ id: 'A', zip: '1', lat: 30, lng: -81 }, { id: 'B', zip: '1', lat: 30 + deg(600), lng: -81 }, { id: 'C', zip: '1', lat: 30 + deg(1250), lng: -81 }, { id: 'D', zip: '2', lat: 30 + deg(100), lng: -81 }, { id: 'E', zip: '1', lat: 30 + deg(3000), lng: -81 }];
  const g = R.neighbourhoodGroups(cases);
  assert.equal(g.A, g.B); assert.equal(g.B, g.C); assert.notEqual(g.A, g.D); assert.notEqual(g.A, g.E);
});
t('split: regional sides kept, neighbours of a blind case go to holdout, a group never straddles, every category gets holdout', () => {
  const tags = (rt, tr) => ({ roofType: rt, tree: tr });
  const cases = [];
  // regional: one blind, one dev, one regression
  cases.push({ id: 'R1', regionalGroup: 'blind', tags: tags('hip', 'clear') }, { id: 'R2', regionalGroup: 'dev', tags: tags('gable', 'heavy') }, { id: 'R3', regionalGroup: 'regression', tags: tags('gable', 'clear') });
  cases.push({ id: 'N1', regionalGroup: null, tags: tags('hip', 'heavy') });   // neighbour of R1
  cases.push({ id: 'N2', regionalGroup: null, tags: tags('complex', 'heavy') });  // neighbour of R2
  for (let i = 0; i < 30; i++) cases.push({ id: 'F' + String(i).padStart(2, '0'), regionalGroup: null, tags: tags(['gable', 'hip', 'complex', 'mixed', 'low-slope'][i % 5], ['clear', 'partial', 'heavy'][i % 3]) });
  const groupOf = Object.fromEntries(cases.map((c) => [c.id, c.id])); groupOf.N1 = 'R1'; groupOf.N2 = 'R2'; groupOf.F01 = 'F00'; groupOf.F02 = 'F00';
  const split = R.assignSplit(cases, groupOf, { salt: 'test', share: 0.3, categoryKeys: ['roofType', 'tree'] });
  assert.equal(split.R1, 'blind'); assert.equal(split.R2, 'dev'); assert.equal(split.R3, 'regression'); assert.equal(split.N1, 'holdout'); assert.equal(split.N2, 'dev');
  assert.equal(new Set(['F00', 'F01', 'F02'].map((id) => split[id])).size, 1, 'one group, one side');
  const hold = cases.filter((c) => R.LAB_SPLIT[split[c.id]] === 'holdout');
  for (const k of ['gable', 'hip', 'complex', 'mixed', 'low-slope']) assert.ok(hold.some((c) => c.tags.roofType === k), 'holdout has ' + k);
  for (const k of ['clear', 'partial', 'heavy']) assert.ok(hold.some((c) => c.tags.tree === k), 'holdout has ' + k);
  assert.ok(hold.length >= 8 && hold.length <= 14, 'about 30%: ' + hold.length);
  assert.deepEqual(R.assignSplit(cases, groupOf, { salt: 'test', share: 0.3, categoryKeys: ['roofType', 'tree'] }), split, 'deterministic');
  assert.throws(() => R.assignSplit([{ id: 'X', regionalGroup: 'blind', tags: tags('hip', 'clear') }, { id: 'Y', regionalGroup: 'dev', tags: tags('hip', 'clear') }], { X: 'g', Y: 'g' }, { salt: 's', categoryKeys: ['roofType'] }), /straddles/);
});
t('lab mapping: only dev and regression reach the development side', () => {
  assert.deepEqual(Object.entries(R.LAB_SPLIT).filter(([, v]) => v === 'development').map(([k]) => k).sort(), ['dev', 'regression']);
});
t('hashes are canonical (key order does not matter)', () => {
  assert.equal(R.sha256({ a: 1, b: [1, { c: 2, d: 3 }] }), R.sha256({ b: [1, { d: 3, c: 2 }], a: 1 }));
  assert.notEqual(R.sha256({ a: 1 }), R.sha256({ a: 2 }));
});

// ---------- holdout guard (made-up files in a temp folder)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-guard-'));
try {
  const evalDir = path.join(tmp, 'eval'); fs.mkdirSync(evalDir);
  const hold = path.join(evalDir, 'holdout-answers.json'); fs.writeFileSync(hold, JSON.stringify({ schema: 'roof-eval-answers-v1', side: 'holdout', answers: { E001: { measurement: { mainSqft: 1 } } } }, null, 1));
  const dev = path.join(evalDir, 'dev-answers.json'); fs.writeFileSync(dev, JSON.stringify({ schema: 'roof-eval-answers-v1', side: 'development', answers: {} }, null, 1));
  const list = path.join(tmp, 'list.json'); fs.writeFileSync(list, JSON.stringify([{ slug: 'a', address: 'x' }]));
  fs.symlinkSync(hold, path.join(tmp, 'innocent.json')); fs.copyFileSync(hold, path.join(tmp, 'copy.json'));
  t('guard refuses the holdout answers by name, by symlink and by content; lets other files through', () => {
    assert.throws(() => assertAgentReadable(hold, evalDir), /EVAL_HOLDOUT_REFUSED/);
    assert.throws(() => assertAgentReadable(path.join(tmp, 'innocent.json'), evalDir), /EVAL_HOLDOUT_REFUSED/);
    assert.throws(() => assertAgentReadable(path.join(tmp, 'copy.json'), evalDir), /EVAL_HOLDOUT_REFUSED/);
    assert.ok(isHoldoutPath(path.join(evalDir, '..', 'eval', 'holdout-answers.json'), evalDir));
    assert.equal(assertAgentReadable(list, evalDir), list); assert.equal(assertAgentReadable(dev, evalDir), dev);
  });
  t('reference-run.mjs refuses a holdout file as its --list', () => {
    let err = ''; try { execFileSync(process.execPath, [path.join(REPO, 'bench', 'reference-run.mjs'), '--list', path.join(tmp, 'copy.json'), '--out', path.join(tmp, 'out')], { stdio: 'pipe' }); } catch (e) { err = String(e.stderr); }
    assert.match(err, /EVAL_HOLDOUT_REFUSED/);
  });
  t('no committed bench, organization or server code names the holdout file outside the allowed owner tools', () => {
    const allowed = new Set(['bench/eval/guard.mjs', 'bench/eval/build-manifest.mjs', 'bench/eval/score_by_category.py', 'bench/eval/eval-test.mjs', 'bench/eval/score_by_category_test.py']);
    const files = execFileSync('git', ['-C', REPO, 'ls-files', 'bench', 'organization', 'server', 'tools', '.github'], { encoding: 'utf8' }).split('\n').filter((f) => /\.(m?js|py|ya?ml|sh|ps1)$/.test(f));
    const bad = files.filter((f) => !allowed.has(f) && fs.existsSync(path.join(REPO, f)) && /holdout-answers|holdout_answers|private[/'", ]+eval\b/.test(fs.readFileSync(path.join(REPO, f), 'utf8')));
    assert.deepEqual(bad, []);
  });

  // The lab's packet builder at the commit the lab workflows pin: only artifact-bound development cases become packets, and it
  // cannot be pointed at the holdout file (path outside its output folder, or a symlink into it). Skipped when the commit is absent.
  const wf = fs.readFileSync(path.join(REPO, '.github', 'workflows', 'roof-cloud.yml'), 'utf8'); const pin = (/ref:\s*([0-9a-f]{40})/.exec(wf) || [])[1];
  const refs = [pin, 'fix/model-fleet-repair', 'origin/fix/model-fleet-repair'].filter(Boolean);
  let tested = 0; const seen = new Set();
  for (const ref of refs) {
    let sha; try { sha = execFileSync('git', ['-C', REPO, 'rev-parse', '--verify', '-q', ref + '^{commit}'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); execFileSync('git', ['-C', REPO, 'cat-file', '-e', sha + ':organization/case-work-packets.mjs'], { stdio: 'ignore' }); } catch { continue; }
    if (seen.has(sha)) continue; seen.add(sha);
    const lab = path.join(tmp, 'lab-' + tested); fs.mkdirSync(lab);
    execFileSync('sh', ['-c', `git -C "${REPO}" archive "${ref}" organization server | tar -x -C "${lab}"`]);
    const src = fs.readdirSync(path.join(lab, 'organization')).filter((f) => f.endsWith('.mjs')).map((f) => fs.readFileSync(path.join(lab, 'organization', f), 'utf8')).join('\n');
    assert.doesNotMatch(src, /holdout-answers|private[/'", ]+eval\b/, 'lab code names the eval folder at ' + ref);
    const { buildCloudCaseWorkPackets } = await import(pathToFileURL(path.join(lab, 'organization', 'case-work-packets.mjs')).href);
    const out = path.join(lab, 'out'); fs.mkdirSync(out); fs.symlinkSync(hold, path.join(out, 'case.json'));
    const bytes = fs.readFileSync(hold), fileSha = (await import('node:crypto')).createHash('sha256').update(bytes).digest('hex');
    const store = { putArtifact: () => ({ hash: 'x' }) };
    const mk = (p) => ({ generated: { cases: [{ id: 'E001', split: 'development', propertyGroup: 'g', inputHash: 'a'.repeat(64), artifacts: { case: { path: p, bytes: bytes.length, sha256: fileSha }, customerData: { path: p, bytes: bytes.length, sha256: fileSha } } }] }, outputDir: out, pdfResults: [], store });
    t(`lab packet builder (${ref.slice(0, 12)}) refuses a symlink to the holdout file`, () => assert.throws(() => buildCloudCaseWorkPackets(mk('case.json')), /CASE_WORK_ARTIFACT_PATH_INVALID/));
    t(`lab packet builder (${ref.slice(0, 12)}) refuses a path outside its output folder`, () => assert.throws(() => buildCloudCaseWorkPackets(mk(path.relative(out, hold))), /CASE_WORK_ARTIFACT_PATH_INVALID/));
    t(`lab packet builder (${ref.slice(0, 12)}) emits nothing for holdout cases`, () => {
      const o = mk('case.json'); o.generated.cases[0].split = 'holdout'; assert.deepEqual(buildCloudCaseWorkPackets(o), []);
    });
    tested++;
  }
  if (!tested) console.log('SKIP lab packet builder: neither the pinned lab commit nor fix/model-fleet-repair is in this checkout');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// ---------- synthetic categories (report.mjs --by-category)
t('synthetic categories from run.mjs rows', () => {
  assert.deepEqual(synthCategories({ wings: 1, levels: 1, meta: { clutter: [], hard: false } }), ['plain']);
  assert.deepEqual(synthCategories({ wings: 3, levels: 2, meta: { clutter: ['chimney', 'tree', 'tree-cut'], hard: true } }), ['tree', 'canopy', 'multi-level', 'multi-wing', 'hard']);
  assert.deepEqual(synthCategories({ wings: 1, levels: 1, detached: true, meta: { clutter: [] } }), ['detached']);
  const row = (o) => ({ areaErrPct: 1, facetsEN: 4, facetsGT: 4, predGT: 6, predEN: 6, pitchMatchPct: 100, ms: 1, ...Object.fromEntries(['eave', 'rake', 'ridge', 'hip', 'valley', 'step', 'wall', 'transition', 'unspecified'].flatMap((k) => [['gt_' + k, 20], ['en_' + k, 20]])), ...o });
  const c = byCategory([row({ wings: 1, levels: 1, meta: { clutter: [] } }), row({ wings: 2, levels: 1, meta: { clutter: ['tree'] } }), { seed: 9, skipped: 'degenerate' }]);
  assert.equal(c.plain.n, 1); assert.equal(c.tree.n, 1); assert.equal(c['multi-wing'].n, 1); assert.equal(c.detached, null);
});

console.log(`\n${passed} passed`);
