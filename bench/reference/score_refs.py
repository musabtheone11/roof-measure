#!/usr/bin/env python3
"""Join traced results with the reference documents. Writes detail.md / detail.csv (private, addresses) and aggregate.json.
Usage: python3 -I score.py <email dir>"""
import sys, os, json, statistics as st, csv
E = sys.argv[1]
P = json.load(open(os.path.join(E, 'properties.json')))
rows = []; fails = []
def pct(a, b): return (a - b) / b * 100 if a is not None and b else None
for p in P:
    if not p.get('slug') or not (p['measure'] or p['adjuster']): continue
    f = os.path.join(E, 'results', p['slug'] + '.json')
    if not os.path.exists(f): fails.append({'slug': p['slug'], 'address': p['address'], 'why': 'not run yet'}); continue
    r = json.load(open(f))
    # one measurement reference per property: email copy preferred over the earlier transcription only when they agree; else keep each
    meas = []
    for m in p['measure']:
        if not any(abs(m['areaSqft'] - x['areaSqft']) < 1.5 and (m['vendor'] or '')[:3] == (x['vendor'] or '')[:3] for x in meas): meas.append(m)
    adj = []
    for a in p['adjuster']:
        if a.get('sketchSf') and not any(abs(a['sketchSf'] - x['sketchSf']) < 0.6 for x in adj): adj.append(a)
    row = {'slug': p['slug'], 'address': p['address'], 'meas': meas, 'adj': adj, 'tearOnly': [a for a in p['adjuster'] if not a.get('sketchSf') and a.get('tearOffSq')]}
    if r.get('error') or not r.get('now') or not r['now'].get('main'):
        row['error'] = r.get('error') or 'no facets traced'; fails.append({'slug': p['slug'], 'address': p['address'], 'why': row['error']}); rows.append(row); continue
    row.update(imagery=r.get('imageryDate'), quality=r.get('imageryQuality'), geoM=(r.get('geocode') or {}).get('toBuildingM'), geoType=(r.get('geocode') or {}).get('locationType'),
               main=r['now']['main']['sloped'], all=r['now']['all']['sloped'], structs=len(r['now']['structures']), facets=r['now']['main']['facets'], pitch=r['now']['main']['predominant'],
               obsc=(r['now'].get('obstruction') or {}).get('footprintObscuredPct'), unresolved=r['now']['main']['status']['unresolved'], inferred=r['now']['main']['status']['inferred'],
               baseMain=(r.get('base') or {}).get('main', {}).get('sloped') if r.get('base') and r['base'].get('main') else None, baseAll=(r.get('base') or {}).get('all', {}).get('sloped') if r.get('base') else None,
               byType=r['now']['main']['byType'], solar=r.get('solarWholeRoofSqft'))
    rows.append(row)

def agg(vals):
    v = [abs(x) for x in vals if x is not None]
    if not v: return None
    return {'n': len(v), 'medianAbsPct': round(st.median(v), 2), 'meanAbsPct': round(st.mean(v), 2), 'within3': sum(x <= 3 for x in v), 'within5': sum(x <= 5 for x in v), 'within10': sum(x <= 10 for x in v), 'over20': sum(x > 20 for x in v), 'medianSignedPct': round(st.median([x for x in vals if x is not None]), 2)}
ok = [r for r in rows if 'main' in r]
A = {'properties': len(rows), 'traced': len(ok), 'notTraced': len(rows) - len(ok)}
ADJ_SCOPES = ('whole',)
def series(kind, which, vendor=None, filt=None):
    out = []
    for r in ok:
        if filt and not filt(r): continue
        if kind == 'meas':
            ms = [m for m in r['meas'] if not vendor or (m['vendor'] or '').startswith(vendor)]
            if not ms: continue
            # a report that lists several structures does not say whether they are separate buildings or parts of one house,
            # so the app's main building is compared with the report's largest structure and with its total, and the nearer is kept
            def pm(w, m):
                if w in ('all', 'baseAll') or not m.get('structuresSqft'): return pct(r[w], m['areaSqft'] if w in ('all', 'baseAll') else m.get('mainAreaSqft') or m['areaSqft'])
                return min(pct(r[w], m['mainAreaSqft']), pct(r[w], m['areaSqft']), key=abs)
            if which == 'closer': e = min((pm(w, m) for m in ms for w in ('main', 'all')), key=abs)
            else:
                if r.get(which) is None: continue
                e = min((pm(which, m) for m in ms), key=abs)
        else:
            refs = [a['sketchSf'] for a in r['adj'] if a.get('scope') in ADJ_SCOPES]
            if not refs: continue
            if which == 'closer': e = min((pct(r[w], ref) for ref in refs for w in ('main', 'all')), key=abs)
            else:
                if r.get(which) is None: continue
                e = min((pct(r[which], ref) for ref in refs), key=abs)
        out.append(e)
    return out
for kind, lab in (('meas', 'measurementReport'), ('adj', 'adjusterSketch')):
    A[lab] = {'scored': 'whole-roof estimates only' if kind == 'adj' else 'all', 'mainStructure': agg(series(kind, 'main')), 'allStructures': agg(series(kind, 'all')), 'closerOfTheTwo': agg(series(kind, 'closer')), 'liveEngineMain': agg(series(kind, 'baseMain')), 'liveEngineAll': agg(series(kind, 'baseAll'))}
ADJ_SCOPES = ('sketch-only',); A['adjusterSketchNoRemovalLine'] = {'mainStructure': agg(series('adj', 'main')), 'allStructures': agg(series('adj', 'all'))}; ADJ_SCOPES = ('whole',)
for v in ('Roofr', 'GAF', 'EagleView'): A['measurementReport'][v] = {'mainStructure': agg(series('meas', 'main', v)), 'closerOfTheTwo': agg(series('meas', 'closer', v))}
clear = lambda r: (r.get('obsc') or 0) < 2 and not r.get('unresolved')
A['measurementReport']['clearRoofs'] = agg(series('meas', 'main', None, clear)); A['measurementReport']['treeRoofs'] = agg(series('meas', 'main', None, lambda r: not clear(r)))
A['measurementReport']['oneStructureTraced'] = agg(series('meas', 'main', None, lambda r: r['structs'] == 1))
# reference against reference: how far apart are the adjuster sketch and the measurement report on the same roof
rr = [min((pct(a['sketchSf'], m['areaSqft']) for a in r['adj'] if a.get('scope') in ('whole', 'sketch-only') for m in r['meas']), key=abs) for r in rows if r['meas'] and any(a.get('scope') in ('whole', 'sketch-only') for a in r['adj'])]
A['adjusterVsMeasurementReport'] = agg(rr)
import collections
A['notTracedReasons'] = dict(collections.Counter((f['why'] or '')[:60] for f in fails))
A['imageryYears'] = dict(sorted(collections.Counter((r.get('imagery') or '?')[:4] for r in ok).items()))
json.dump(A, open(os.path.join(E, 'aggregate.json'), 'w'), indent=1)
sq = lambda x: '' if x is None else f'{x / 100:.2f}'
pc = lambda x: '' if x is None else f'{x:+.1f}%'
def band(e):
    if e is None: return ''
    e = abs(e); return 'within 3%' if e <= 3 else 'within 5%' if e <= 5 else '5 to 10%' if e <= 10 else '10 to 20%' if e <= 20 else 'over 20%'
with open(os.path.join(E, 'detail.csv'), 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['Address', 'Result vs measurement report', 'App SQ (main building)', 'Measurement report', 'Report SQ compared', 'Difference SQ', 'Difference %', 'App SQ (all buildings on the lot)', 'Buildings traced', 'Adjuster sketch SQ', 'Adjuster scope', 'App vs adjuster %', 'Adjuster tear-off SQ', 'Google imagery date', 'Imagery quality', 'Tree cover %', 'Note'])
    for r in sorted(rows, key=lambda r: r['address'] or ''):
        mref = lambda x: (min((x['mainAreaSqft'], x['areaSqft']), key=lambda a: abs((r.get('main') or 0) - a)) if x.get('structuresSqft') else x.get('mainAreaSqft') or x['areaSqft'])
        m = min(r['meas'], key=lambda x: abs((r.get('main') or 0) - mref(x))) if r['meas'] else None
        a = (sorted(r['adj'], key=lambda x: x.get('scope') not in ('whole', 'sketch-only')) or [None])[0]
        tear = (a or {}).get('tearOffSq') or (r['tearOnly'][0]['tearOffSq'] if r['tearOnly'] else None)
        note = []; em = pct(r.get('main'), mref(m)) if m and 'main' in r else None
        if m and m.get('structuresSqft'): note.append('report covers ' + str(len(m['structuresSqft'])) + ' buildings (' + ', '.join(f'{x / 100:.2f}' for x in m['structuresSqft']) + ' SQ, total ' + f"{m['areaSqft'] / 100:.2f}" + '): compared with the nearer of the largest and the total')
        if 'error' in r: note.append('NOT TRACED: ' + r['error'][:110])
        if len(r['meas']) > 1 and len(set(round(x['areaSqft']) for x in r['meas'])) > 1: note.append('other reports: ' + ', '.join(f"{x['vendor']} {x['areaSqft'] / 100:.2f}" for x in r['meas'] if x is not m))
        if len(r['adj']) > 1: note.append('other adjuster sketches: ' + ', '.join(f"{x['sketchSf'] / 100:.2f} ({x.get('scope')})" for x in r['adj'] if x is not a))
        if (r.get('geoM') or 0) > 30: note.append(f"building picked {r['geoM']:.0f} m from the address point")
        if r.get('geoType') and r['geoType'] != 'ROOFTOP': note.append('address located approximately (' + r['geoType'].lower().replace('_', ' ') + ')')
        scored = a and a.get('scope') in ('whole', 'sketch-only')
        scope = {'whole': 'whole roof', 'sketch-only': 'sketch only, no removal line read', 'partial': 'partial repair (not scored)', 'ambiguous': 'totals disagree (not scored)'}.get((a or {}).get('scope'), '')
        res = 'NOT TRACED' if 'error' in r else band(em) if m else 'no measurement report'
        w.writerow([r['address'], res, sq(r.get('main')), m['vendor'] if m else '', sq(mref(m)) if m else '', '' if em is None else f"{(r['main'] - mref(m)) / 100:+.2f}", pc(em), sq(r.get('all')), r.get('structs', ''),
                    sq(a['sketchSf']) if a else '', scope, pc(pct(r.get('main'), a['sketchSf'])) if scored and 'main' in r else '', '' if tear is None else f'{tear:.2f}', r.get('imagery', ''), r.get('quality', ''), '' if r.get('obsc') is None else f"{r['obsc']:.0f}", '; '.join(note)])
# extra aggregate cuts
def cut(f): return agg(series('meas', 'main', None, f))
A['byImageryYear'] = {'2012-2016': cut(lambda r: (r.get('imagery') or '9') <= '2016-12-31'), '2019': cut(lambda r: (r.get('imagery') or '')[:4] == '2019'), '2021-2024': cut(lambda r: (r.get('imagery') or '') >= '2021')}
A['byImageryQuality'] = {q: cut(lambda r, q=q: r.get('quality') == q) for q in ('HIGH', 'MEDIUM')}
dsq = [min(min(abs(r['main'] - (x.get('mainAreaSqft') or x['areaSqft'])), abs(r['main'] - x['areaSqft']) if x.get('structuresSqft') else 1e9) for x in r['meas']) / 100 for r in ok if r['meas']]
A['squares'] = {'n': len(dsq), 'medianAbsSq': round(st.median(dsq), 2), 'within1Sq': sum(x <= 1 for x in dsq), 'within2Sq': sum(x <= 2 for x in dsq), 'over5Sq': sum(x > 5 for x in dsq)}
A['counts'] = {'withMeasurementReport': sum(bool(r['meas']) for r in rows), 'withAdjusterEstimate': sum(bool(r['adj'] or r['tearOnly']) for r in rows), 'withBoth': sum(bool(r['meas'] and r['adj']) for r in rows), 'adjusterScopes': dict(collections.Counter(a.get('scope') for r in rows for a in r['adj']))}
json.dump(A, open(os.path.join(E, 'aggregate.json'), 'w'), indent=1)
print(json.dumps(A, indent=1))
