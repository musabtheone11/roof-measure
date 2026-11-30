// Trace properties with the current engine (and optionally a second engine) and write one private result file per property.
//   Key=<google key> node reference-run.mjs --list <json file of [{slug,address}]> --out <dir> [--base <engine dir>] [--jobs n]
//   node reference-run.mjs --one <slug> --address "<address>" --out <dir> [--base <engine dir>]      (worker mode)
// Reference numbers are never read here: the list holds addresses only. Rasters are cached under bench/private/cache.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { fetchProperty, runApp, ROOT } from './appcore.mjs';
import { assertAgentReadable } from './eval/guard.mjs';
const RM = createRequire(import.meta.url)('../roofmodel.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const TYPES = ['eave', 'rake', 'ridge', 'hip', 'valley', 'step', 'wall', 'transition'];
const OUT = arg('out'); if (!OUT) throw new Error('--out <dir> is required'); fs.mkdirSync(OUT, { recursive: true });

function measure(facets, edges) {
  let sloped = 0, plan = 0; const pitchAreas = {}; const st = { measured: 0, inferred: 0, unresolved: 0 };
  for (const f of facets) { const m = RM.facetMeasure(f); sloped += m.sloped; plan += m.plan; pitchAreas[f.pitch] = (pitchAreas[f.pitch] || 0) + m.sloped;
    const s = RM.statusOf(f); if (s !== 'measured' && f.inferredSqft > 0 && f.inferredSqft < m.sloped) { st[s] += f.inferredSqft; st.measured += m.sloped - f.inferredSqft; } else st[s] += m.sloped; }
  const byType = {}; for (const t of TYPES) byType[t] = 0;
  for (const e of edges) { const m = RM.lineMeasure({ type: e.type, path: e.path, factor: e.factor, autoType: e.type }, null, 6); byType[e.type] = (byType[e.type] || 0) + m.trueFt; }
  let pred = null, pa = -1; for (const [p, a] of Object.entries(pitchAreas)) if (a > pa) { pa = a; pred = +p; }
  return { sloped, plan, facets: facets.length, predominant: pred, pitchAreas, byType, status: st };
}
const summarize = (run) => {
  const structs = [...new Set(run.facets.map((f) => f.struct))].sort((a, b) => a - b);
  const per = structs.map((s) => ({ struct: s, ...measure(run.facets.filter((f) => f.struct === s), run.edges.filter((e) => e.struct === s)) }));
  const ob = run.info && run.info.obstruction;
  return { all: measure(run.facets, run.edges), main: per[0] || null, structures: per.map((p) => ({ struct: p.struct, sloped: p.sloped, plan: p.plan, facets: p.facets })),
    obstruction: ob ? { footprintObscuredPct: ob.footprintObscuredPct, hiddenZones: (ob.hiddenZones || []).length, hiddenUpperSqft: (ob.hiddenZones || []).reduce((a, z) => a + (z.upperSqft || 0), 0) } : null, ms: run.ms };
};

if (arg('one')) {
  const slug = arg('one'), address = arg('address'); const rec = { slug, address };
  try {
    const prop = await fetchProperty(address, { slug });
    const d = prop.layers.imageryDate; rec.imageryDate = d ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}` : null; rec.imageryQuality = prop.layers.imageryQuality || null;
    const c = prop.main.center, k = RM.scale(c.latitude); rec.geocode = { formatted: prop.loc.formatted || null, locationType: prop.loc.locationType || null, toBuildingM: Math.hypot((prop.loc.lng - c.longitude) * k.kx, (prop.loc.lat - c.latitude) * k.ky) };
    rec.solarWholeRoofSqft = prop.main.solarPotential && prop.main.solarPotential.wholeRoofStats ? prop.main.solarPotential.wholeRoofStats.areaMeters2 * 10.7639104 : null;
    rec.now = summarize(await runApp(prop, ROOT, { quiet: true }));
    if (arg('base')) rec.base = summarize(await runApp(prop, arg('base'), { quiet: true }));
  } catch (e) { rec.error = String(e && e.message || e).slice(0, 300); }
  fs.writeFileSync(path.join(OUT, slug + '.json'), JSON.stringify(rec));
  process.exit(0);
}

const list = JSON.parse(fs.readFileSync(assertAgentReadable(arg('list')), 'utf8')).filter((p) => arg('redo') || !fs.existsSync(path.join(OUT, p.slug + '.json')));
const jobs = +arg('jobs', Math.max(1, Math.min(8, os.cpus().length - 1))); let i = 0, done = 0, failed = 0;
const self = fileURLToPath(import.meta.url);
await Promise.all(Array.from({ length: jobs }, async () => {
  while (i < list.length) {
    const p = list[i++];
    await new Promise((res) => { const a = [self, '--one', p.slug, '--address', p.address, '--out', OUT]; if (arg('base')) a.push('--base', arg('base'));
      const ch = spawn(process.execPath, a, { stdio: 'ignore', timeout: 600000 }); ch.on('exit', (code) => { done++; if (code !== 0 || !fs.existsSync(path.join(OUT, p.slug + '.json'))) { failed++; fs.writeFileSync(path.join(OUT, p.slug + '.json'), JSON.stringify({ slug: p.slug, address: p.address, error: 'trace process ended with code ' + code })); } if (done % 10 === 0) console.log(`${done}/${list.length}`); res(); }); });
  }
}));
console.log(`done ${done}, process failures ${failed}`);
