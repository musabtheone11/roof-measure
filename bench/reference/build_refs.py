#!/usr/bin/env python3
"""Group parsed documents (and the earlier Drive truth files) by property. Writes properties.json and list-all.json (addresses only).
Usage: python3 -I build_refs.py <email dir> <drive truth dir>"""
import sys, os, re, json, glob, collections
E, TRUTH = sys.argv[1], sys.argv[2]
SUF = {'drive': 'dr', 'street': 'st', 'road': 'rd', 'avenue': 'ave', 'court': 'ct', 'lane': 'ln', 'circle': 'cir', 'boulevard': 'blvd', 'place': 'pl', 'trail': 'trl', 'terrace': 'ter', 'parkway': 'pkwy', 'highway': 'hwy', 'cove': 'cv', 'way': 'way', 'loop': 'loop', 'point': 'pt', 'trace': 'trce', 'crossing': 'xing', 'square': 'sq', 'run': 'run', 'path': 'path', 'bluff': 'blf', 'ridge': 'rdg', 'creek': 'crk'}
SUFS = set(SUF.values()) | set(SUF) | {'tr', 'cr', 'av', 'bv', 'pkw', 'crt', 'cres', 'crescent', 'walk', 'pass', 'row', 'bend', 'landing', 'lndg', 'hollow', 'holw', 'glen', 'gln', 'station', 'manor', 'mnr'}
DIRS = {'n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw', 'north', 'south', 'east', 'west'}
def key(addr):
    if not addr: return None
    a = addr.lower().replace('united states', ''); zm = re.search(r'\b(\d{5})(-\d{4})?\s*$', a.strip(' ,.')); z = zm.group(1) if zm else ''
    street = a.split(',')[0]; m = re.match(r'\s*(\d{1,6})\s+(.*)', street)
    if not m: return None
    w = [x for x in re.sub(r'[^a-z0-9 ]', ' ', m.group(2)).split() if x not in DIRS]
    while len(w) > 1 and w[-1] in SUFS: w.pop()
    w = [x for x in w if x not in ('apt', 'unit', 'lot')]
    return m.group(1) + ' ' + ' '.join(w[:3]), z

def adjuster_area(grand, sections, tear):
    """Return (areaSf, scope). The roof total is the Grand Total Areas figure when the sketch sections agree with it, or the single
    sketch section when there is no grand total. 'whole' = the removal squares match that total; 'sketch-only' = a consistent total
    but no removal line read; 'partial' = removal covers clearly less; 'ambiguous' = the document's own totals disagree."""
    G = grand if grand and grand > 100 else None
    D = []
    for x in sections or []:
        if x and x > 100 and not (G and abs(x - G) < 0.6) and not any(abs(x - y) < 0.6 for y in D): D.append(x)
    if G and (not D or abs(sum(D) - G) <= 0.01 * G): total = G
    elif not G and len(D) == 1: total = D[0]
    elif not G and len(D) > 1: return (round(sum(D), 2), 'ambiguous')
    elif not G: return (None, 'no-sketch')
    else: return (G, 'ambiguous')
    if not tear: return (total, 'sketch-only')
    if abs(total - tear * 100) <= 0.03 * total: return (total, 'whole')
    if tear * 100 < 0.9 * total: return (total, 'partial')
    return (total, 'ambiguous')
man = {}
for f in glob.glob(os.path.join(E, 'manifest-*.jsonl')):
    for l in open(f):
        try: r = json.loads(l)
        except Exception: continue
        if r.get('path'): man[os.path.basename(r['path'])[:-4]] = r
props = collections.OrderedDict()
def prop(addr):
    k = key(addr)
    if not k: return None
    for pk, p in props.items():   # same number + street words; zip must agree when both have one
        if pk[0] == k[0] and (not pk[1] or not k[1] or pk[1] == k[1]): return p
    p = {'key': k[0], 'zip': k[1], 'addresses': [], 'measure': [], 'adjuster': [], 'contractor': []}; props[k] = p; return p
# 1. earlier Drive truth files
for f in sorted(glob.glob(os.path.join(TRUTH, '*.json'))):
    T = json.load(open(f)); mr, ad = T.get('measurementReport') or {}, T.get('adjusterReport') or {}
    notes = ' '.join(str(x) for x in (T.get('notes'), mr.get('notes')) if x)
    printed = re.search(r"ADDRESS MISMATCH.*?prints '([^']+)'", notes)
    p = prop(T['address'])
    if p is None: continue
    p['driveSlug'] = os.path.basename(f)[:-5]; p['addresses'].append(T['address'])
    v = lambda x: x.get('value') if isinstance(x, dict) else None
    if v(mr.get('areaSqft')):
        sts = [x.get('areaSqft') for x in (mr.get('structures') or []) if isinstance(x, dict) and x.get('areaSqft')]
        e = {'src': 'drive', 'vendor': mr.get('vendor'), 'areaSqft': v(mr['areaSqft']), 'mainAreaSqft': max(sts) if len(sts) > 1 else v(mr['areaSqft']), 'structuresSqft': sts if len(sts) > 1 else None, 'facets': v(mr.get('facets')), 'pitch': v(mr.get('predominantPitch')), 'ft': {k: v(x) for k, x in (mr.get('ft') or {}).items()}}
        if printed:   # the report itself names another house: it is that house's reference, not this folder's
            q = prop(printed.group(1) + ',' + T['address'].split(',', 1)[1]); p['mislabelled'] = printed.group(1)
            if q is not None: q['addresses'].append(printed.group(1) + ',' + T['address'].split(',', 1)[1]); q['measure'].append(e)
        else: p['measure'].append(e)
    sk = ad.get('roofSketch') or {}
    if v(sk.get('surfaceAreaSf')): 
        tear = [li['qty'] for li in ad.get('lineItems') or [] if li.get('unit') == 'SQ' and re.search(r'tear off|remove', li.get('description', ''), re.I) and not re.search(r'felt|steep|high', li.get('description', ''), re.I)]
        p['adjuster'].append({'src': 'drive', 'carrier': ad.get('carrier'), 'sketchSf': v(sk['surfaceAreaSf']), 'tearOffSq': round(sum(tear), 2) if tear else None, 'scope': 'whole' if ad.get('scope') == 'whole-roof' else 'partial', 'ridgeLf': v(sk.get('ridgeLf')), 'hipLf': v(sk.get('hipLf')), 'perimeterLf': v(sk.get('perimeterLf'))})
# 2. email documents (a document a reviewer read is taken from the reviewer, not from the script)
reviewed = {}
for f in sorted(glob.glob(os.path.join(E, 'reviewed-*.jsonl'))):
    for l in open(f):
        l = l.strip()
        if not l.startswith('{'): continue
        try: r = json.loads(l)
        except Exception: continue
        reviewed[r.get('file')] = r
unplaced = []
for l in open(os.path.join(E, 'parsed.jsonl')):
    r = json.loads(l); k = r['kind']; m = man.get(r['file'], {})
    if r['file'] in reviewed: continue
    if k in ('roofr', 'gaf', 'eagleview'):
        if not r.get('areaSqft'): unplaced.append({'file': r['file'], 'kind': k, 'why': 'no area printed', 'filename': m.get('filename')}); continue
        p = prop(r.get('address'))
        if p is None: unplaced.append({'file': r['file'], 'kind': k, 'why': 'no address', 'filename': m.get('filename')}); continue
        p['addresses'].append(r['address'])
        sts = r.get('structuresSqft'); e = {'src': 'email', 'file': r['file'], 'vendor': r['vendor'], 'areaSqft': r['areaSqft'], 'mainAreaSqft': max(sts) if sts else r['areaSqft'], 'structuresSqft': sts, 'facets': r.get('facets'), 'pitch': r.get('predominantPitch'), 'flatSqft': r.get('flatSqft'), 'ft': r.get('ft'), 'latlng': r.get('latlng')}
        same = [x for x in p['measure'] if abs(x['areaSqft'] - e['areaSqft']) < 1.5]
        if same:
            for x in same:
                if e.get('structuresSqft') and not x.get('structuresSqft'): x['structuresSqft'] = e['structuresSqft']; x['mainAreaSqft'] = e['mainAreaSqft']
        else: p['measure'].append(e)
    elif k == 'xact':
        sk = r.get('sketch') or {}; sec = r.get('sketchSectionsSf') or []
        sf, scope = adjuster_area(sk.get('surfaceAreaSf'), sec, r.get('tearOffSq'))
        if not sf and r.get('tearOffSq') is None: unplaced.append({'file': r['file'], 'kind': 'xact', 'why': 'no roof quantity read', 'filename': m.get('filename'), 'contractor': r.get('contractor')}); continue
        p = prop(r.get('address'))
        if p is None:
            fn = m.get('filename') or ''; a2 = re.search(r'(\d{2,6} [A-Za-z0-9 .\']+?)(?:\.pdf|\(|$)', fn, re.I)
            p = prop(a2.group(1)) if a2 else None
        if p is None: unplaced.append({'file': r['file'], 'kind': 'xact', 'why': 'no address', 'filename': m.get('filename'), 'contractor': r.get('contractor')}); continue
        if r.get('address'): p['addresses'].append(r['address'])
        e = {'src': 'email', 'file': r['file'], 'carrier': r.get('carrier'), 'sketchSf': sf, 'scope': scope, 'grandTotalSf': sk.get('surfaceAreaSf'), 'sections': sec, 'tearOffSq': r.get('tearOffSq'), 'installSq': r.get('installSq'), 'ridgeLf': sk.get('ridgeLf'), 'hipLf': sk.get('hipLf'), 'perimeterLf': sk.get('perimeterLf'), 'estimateDate': r.get('estimateDate'), 'source': r.get('source')}
        (p['contractor'] if r.get('contractor') else p['adjuster']).append(e)
    elif k in ('no-text', 'other', 'gaf-partial'):
        fn = (m.get('filename') or '') + ' ' + (m.get('subject') or '')
        if k == 'no-text' or re.search(r'adjust|estimate|claim|roof report|measure', fn, re.I): unplaced.append({'file': r['file'], 'kind': k, 'why': 'needs a read', 'filename': m.get('filename'), 'subject': m.get('subject'), 'head': r.get('head')})
nrev = collections.Counter()
for fid, r in reviewed.items():
    dt = r.get('docType'); nrev[dt] += 1
    if dt not in ('insurer-estimate', 'contractor-estimate', 'measurement-report'): continue
    p = prop(r.get('address'))
    if p is None: nrev['no address'] += 1; continue
    p['addresses'].append(r['address'])
    if dt == 'measurement-report':
        if r.get('areaSqft') and not re.search(r'diversity|in-house', r.get('vendor') or '', re.I): p['measure'].append({'src': 'email-reviewed', 'file': fid, 'vendor': r.get('vendor'), 'areaSqft': r['areaSqft'], 'mainAreaSqft': r['areaSqft'], 'facets': r.get('facets'), 'pitch': r.get('predominantPitch'), 'ft': {}, 'confidence': r.get('confidence')})
        continue
    sf, scope = adjuster_area(r.get('sketchSurfaceAreaSf'), r.get('sketchSectionsSf') or [], r.get('tearOffSq'))
    if r.get('scope') in ('partial', 'repair-only', 'no-roof-scope') and scope not in ('whole',): scope = 'partial'
    if not sf and not r.get('tearOffSq'): nrev['no quantity'] += 1; continue
    e = {'src': 'email-reviewed', 'file': fid, 'carrier': r.get('carrier'), 'sketchSf': sf, 'scope': scope, 'grandTotalSf': r.get('sketchSurfaceAreaSf'), 'sections': r.get('sketchSectionsSf') or [], 'tearOffSq': r.get('tearOffSq'), 'installSq': r.get('installSq'), 'ridgeLf': r.get('ridgeLf'), 'hipLf': r.get('hipLf'), 'perimeterLf': r.get('perimeterLf'), 'estimateDate': r.get('estimateDate'), 'confidence': r.get('confidence'), 'note': r.get('note')}
    (p['contractor'] if dt == 'contractor-estimate' else p['adjuster']).append(e)
unplaced = [u for u in unplaced if u['file'] not in reviewed]
print('reviewed', dict(nrev))
def slug(a): return re.sub(r'[^a-z0-9]+', '-', a.lower().split(',')[0]).strip('-')
out = []
for p in props.values():
    # best address for geocoding: a measurement-report address, else the longest one seen
    cands = sorted(set(p['addresses']), key=lambda a: (-bool(re.search(r'\d{5}', a)), -len(a)))
    p['address'] = cands[0] if cands else None
    p['slug'] = p.get('driveSlug') or (slug(p['address']) if p['address'] else None)
    out.append(p)
json.dump(out, open(os.path.join(E, 'properties.json'), 'w'), indent=1)
json.dump(unplaced, open(os.path.join(E, 'unplaced.json'), 'w'), indent=1)
L = [{'slug': p['slug'], 'address': p['address']} for p in out if p['slug'] and (p['measure'] or p['adjuster'])]
json.dump(L, open(os.path.join(E, 'list-all.json'), 'w'))
c = collections.Counter(); 
for p in out: c['props'] += 1; c['with measure'] += bool(p['measure']); c['with adjuster'] += bool(p['adjuster']); c['both'] += bool(p['measure'] and p['adjuster']); c['contractor only'] += bool(p['contractor'] and not p['measure'] and not p['adjuster'])
print(dict(c), 'to trace', len(L), 'unplaced', len(unplaced), collections.Counter(u['why'] for u in unplaced))
