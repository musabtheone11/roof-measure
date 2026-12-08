import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import json, glob, re, collections, difflib

W = {'BUR': 15, 'Shingles': 15, 'Single-ply': 15, 'Mod bit': 15, 'Metal': 10, 'Tile': 10,
     'Safety': 10, 'Waterproofing': 5, 'Drains/gutters': 5}

def norm(t): return re.sub(r'[^a-z0-9 ]', '', (t or '').lower())

old = [l.rstrip('\n').split('\t') for l in open(ROOT + '/practice3/bank_all.tsv', encoding='utf-8')][1:]
oldq = [(norm(o[3]), norm(o[4])) for o in old]
prior = {}

rows = []
for f in sorted(glob.glob(ROOT + '/practice3/results/*.json')):
    if f.endswith('.answers.json'): continue
    agent = f.split('/')[-1][:-5]
    try: data = json.load(open(f, encoding='utf-8'))
    except Exception as e: print('BAD JSON', f, e); continue
    for r in data:
        if not isinstance(r, dict) or not r.get('key'): continue
        if r.get('key_disputed'): continue
        if r.get('area') in ('Business/law',): continue
        r['agent'] = agent
        r['kind'] = 'retake' if agent.startswith('check') else 'fresh'
        rows.append(r)

# fresh: drop repeats of round 1 and repeats across fresh agents
fresh, seen, dropped_old, dropped_dup = [], [], 0, 0
for r in [r for r in rows if r['kind'] == 'fresh']:
    n, k = norm(r.get('q')), norm(r.get('key'))
    if any(difflib.SequenceMatcher(None, n, oq).ratio() > 0.85 and (k == ok or difflib.SequenceMatcher(None, k, ok).ratio() > 0.8) for oq, ok in oldq):
        dropped_old += 1; continue
    if any(difflib.SequenceMatcher(None, n, s[0]).ratio() > 0.85 and k == s[1] for s in seen):
        dropped_dup += 1; continue
    seen.append((n, k)); fresh.append(r)
retake = [r for r in rows if r['kind'] == 'retake']

def sc(rs):
    n = len(rs); c = sum(1 for r in rs if r.get('correct') is True)
    g = [r for r in rs if r.get('basis') == 'guess']
    strict = sum(1 for r in rs if r.get('correct') is True and r.get('basis') != 'guess') + 0.25 * len(g)
    return {'n': n, 'correct': c, 'pct': round(100 * c / n, 1) if n else 0,
            'strict_pct': round(100 * strict / n, 1) if n else 0,
            'basis': dict(collections.Counter(r.get('basis') for r in rs)),
            'basis_correct': {b: sum(1 for r in rs if r.get('basis') == b and r.get('correct') is True) for b in ('sheet', 'reasoned', 'guess')}}

def weighted(rs, key='pct'):
    base = sc(rs)
    tot = 0
    for a, w in W.items():
        sub = [r for r in rs if r.get('area') == a]
        s = sc(sub) if sub else {'n': 0, 'correct': 0}
        if key == 'pct':
            acc = (s['correct'] + 5 * base['pct'] / 100) / (s['n'] + 5)
        else:
            st = sum(1 for r in sub if r.get('correct') is True and r.get('basis') != 'guess') + 0.25 * sum(1 for r in sub if r.get('basis') == 'guess')
            acc = (st + 5 * base['strict_pct'] / 100) / (len(sub) + 5)
        tot += w * acc
    return round(tot, 1)

out = {'counts': {'retake': len(retake), 'fresh_kept': len(fresh), 'fresh_dropped_as_round1': dropped_old, 'fresh_dropped_dup': dropped_dup}}
out['retake'] = sc(retake)
out['retake_round1_t2_same_qs'] = round(100 * sum(1 for r in retake if prior.get(r.get('id'), {}).get('t2')) / max(1, len(retake)), 1)
out['retake_round1_t1_same_qs'] = round(100 * sum(1 for r in retake if prior.get(r.get('id'), {}).get('t1')) / max(1, len(retake)), 1)
out['fresh'] = sc(fresh)
out['fresh_weighted'] = {'as_graded': weighted(fresh), 'strict': weighted(fresh, 'strict')}
out['retake_weighted'] = {'as_graded': weighted(retake), 'strict': weighted(retake, 'strict')}
out['by_agent'] = {}
for a in sorted(set(r['agent'] for r in rows)):
    rs = [r for r in (retake + fresh) if r['agent'] == a]
    s = sc(rs)
    out['by_agent'][a] = {'n': s['n'], 'pct': s['pct'], 'strict_pct': s['strict_pct'], 'pass': s['pct'] >= 70}
for name, rs in (('fresh', fresh), ('retake', retake)):
    out[f'by_area_{name}'] = {a: {k: v for k, v in sc([r for r in rs if r.get('area') == a]).items() if k in ('n', 'pct', 'strict_pct')} for a in sorted(set(r.get('area') for r in rs))}
loc = collections.Counter(re.sub(r'\d+', '', (r.get('loc') or '')[:1]) for r in fresh + retake if r.get('basis') in ('sheet', 'reasoned') and r.get('correct'))
out['found_on'] = dict(loc)
json.dump({'summary': out, 'fresh': fresh, 'retake': retake}, open(ROOT + '/practice3/merged3.json', 'w', encoding='utf-8'), indent=1)
print(json.dumps(out, indent=1))

def proj(rs):
    n = len(rs); cov = [r for r in rs if r.get('basis') in ('sheet', 'reasoned')]; cc = sum(1 for r in cov if r.get('correct') is True)
    base = 80 * cc / n; un = 80 * (n - len(cov)) / n
    return {'n': n, 'cov_pct': round(100 * len(cov) / n, 1), 'acc_pct': round(100 * cc / max(1, len(cov)), 1), 'sheet_backed_80': round(base, 1),
            'g25': round(base + .25 * un, 1), 'g40': round(base + .40 * un, 1), 'g50': round(base + .50 * un, 1), 'g60': round(base + .60 * un, 1)}
print('PROJ fresh', json.dumps(proj(fresh)))
if retake: print('PROJ check', json.dumps(proj(retake)))
