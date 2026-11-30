#!/usr/bin/env python3
"""Score a reference-run result folder against the frozen roof test set, by category and split.

  python3 -I bench/eval/score_by_category.py <run dir> [--ref measurement|adjuster] [--md out.md] [--json out.json]
  python3 -I bench/eval/score_by_category.py --compare <run A> <run B> [--ref ...] [--md out.md]
  holdout (owner only):  ROOF_EVAL_HOLDOUT_OWNER=1 python3 -I bench/eval/score_by_category.py <run dir> --holdout

<run dir> holds one <slug>.json per property from bench/reference-run.mjs. The manifest and answers are read from
bench/private/eval (or --eval-dir). Without --holdout only the development answers are opened: the holdout answer
file is never read, and the output covers development cases only. Holdout reads are refused under CI and logged.

The reference is fixed in advance by the manifest builder (first report on file; its largest structure when it lists
several), never chosen by closeness to the app's figure. Rates are over traced roofs, with Wilson 95% intervals; a
refused roof (no facets traced) is a separate column and a miss in "<=10% incl. refused". The median absolute area
difference carries a property-bootstrap 95% interval. Line errors are in feet against the reference wherever it prints
the type (a printed zero counts); pitch error is the predominant pitch difference in /12.
"""
import json, math, os, random, statistics as st, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_EVAL = os.path.normpath(os.path.join(HERE, '..', 'private', 'eval'))
SIDES = ('development', 'holdout')
LINES = (('eave', ('eave',)), ('rake', ('rake',)), ('ridge+hip', ('ridge', 'hip')), ('valley', ('valley',)))
THIN = 10
BOOT = 2000


# ---------- statistics ----------
def wilson(k, n, z=1.96):
    if n == 0: return (None, None)
    p = k / n; d = 1 + z * z / n; c = (p + z * z / (2 * n)) / d; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, c - h), min(1.0, c + h))


def bootstrap_median(vals, reps=BOOT, seed=20261130):
    if not vals: return (None, None)
    if len(vals) == 1: return (vals[0], vals[0])
    rnd = random.Random(seed); n = len(vals); meds = []
    for _ in range(reps): meds.append(st.median(vals[rnd.randrange(n)] for _ in range(n)))
    meds.sort(); return (meds[int(0.025 * reps)], meds[min(reps - 1, int(0.975 * reps))])


def overlap(a, b):
    return a[0] is not None and b[0] is not None and a[0] <= b[1] and b[0] <= a[1]


# ---------- data ----------
def guard_holdout():
    """The holdout answers are for the owner's final check only. Refuse in CI and without the explicit owner switch."""
    if os.environ.get('GITHUB_ACTIONS') or os.environ.get('CI'): raise SystemExit('holdout answers are never read under CI')
    if os.environ.get('ROOF_EVAL_HOLDOUT_OWNER') != '1': raise SystemExit('holdout scoring needs ROOF_EVAL_HOLDOUT_OWNER=1 (owner only); development scoring needs no flag')


def load_eval(eval_dir, holdout=False, run_dirs=()):
    man = json.load(open(os.path.join(eval_dir, 'manifest.json')))
    answers = {}
    files = ['dev-answers.json'] + (['holdout-answers.json'] if holdout else [])
    if holdout:
        guard_holdout()
        with open(os.path.join(eval_dir, 'holdout-access.log'), 'a') as fh:
            fh.write(json.dumps({'at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'runs': [os.path.basename(os.path.normpath(r)) for r in run_dirs], 'pid': os.getpid()}) + '\n')
    for f in files:
        a = json.load(open(os.path.join(eval_dir, f)))
        if a.get('manifestSha256') != man.get('manifestSha256'): raise SystemExit(f'{f} was built for another manifest')
        answers.update(a['answers'])
    cases = [c for c in man['cases'] if c['labSplit'] == 'development' or holdout]
    return man, cases, answers


def read_result(run_dir, slug):
    f = os.path.join(run_dir, slug + '.json')
    if not os.path.exists(f): return None
    return json.load(open(f))


def case_row(case, ans, res, ref='measurement'):
    """One scored row: the app's numbers against the fixed reference. state: scored | refused | not-run | no-reference."""
    row = {'id': case['id'], 'side': case['labSplit'], 'tags': case['tags'], 'reviewed': case['reviewStatus'] in ('hand-transcribed', 'reader-read', 'script-read + spot-checked')}
    if ref == 'measurement':
        m = ans.get('measurement'); refA = m and m.get('mainSqft')
    else:
        m = None; a = ans.get('adjusterWhole'); refA = a and a.get('sketchSqft')
        row['reviewed'] = bool(a) and a.get('reviewStatus') in ('hand-transcribed', 'reader-read', 'script-read + spot-checked')
    if not refA: row['state'] = 'no-reference'; return row
    row['refSqft'] = refA
    if res is None: row['state'] = 'not-run'; return row
    now = res.get('now') or {}
    if res.get('error') or not now.get('main'):
        row['state'] = 'refused'; return row
    mn = now['main']; row['state'] = 'scored'
    row['areaPct'] = (mn['sloped'] - refA) / refA * 100
    if m:
        if m.get('pitch') is not None and mn.get('predominant') is not None: row['pitchErr'] = mn['predominant'] - m['pitch']
        ft = m.get('ft') or {}; by = mn.get('byType') or {}
        for name, parts in LINES:
            if all(ft.get(p) is not None for p in parts): row['ft_' + name] = sum(by.get(p) or 0 for p in parts) - sum(ft[p] for p in parts)
    return row


def summarize(rows):
    """Aggregate over rows that have a reference."""
    rows = [r for r in rows if r['state'] != 'no-reference']
    sc = [r for r in rows if r['state'] == 'scored']; e = [r['areaPct'] for r in sc]; ab = [abs(x) for x in e]
    n = len(sc); refused = sum(r['state'] == 'refused' for r in rows); notrun = sum(r['state'] == 'not-run' for r in rows)
    s = {'cases': len(rows), 'reviewed': sum(r['reviewed'] for r in rows), 'traced': n, 'refused': refused, 'notRun': notrun}
    if n:
        s['medianAbsPct'] = st.median(ab); s['medianAbsCI'] = bootstrap_median(ab)
        s['biasPct'] = st.median(e); s['biasCI'] = bootstrap_median(e)
        for k, lim, cmp in (('within3', 3, 'le'), ('within5', 5, 'le'), ('within10', 10, 'le'), ('over20', 20, 'gt')):
            c = sum((x <= lim) if cmp == 'le' else (x > lim) for x in ab); s[k] = c; s[k + 'CI'] = wilson(c, n)
        d = n + refused; s['within10InclRefused'] = s['within10']; s['within10InclRefusedCI'] = wilson(s['within10'], d)
        pe = [abs(r['pitchErr']) for r in sc if 'pitchErr' in r]
        if pe: s['pitch'] = {'n': len(pe), 'medianAbs12': st.median(pe), 'exact': sum(x == 0 for x in pe)}
        for name, _ in LINES:
            v = [r['ft_' + name] for r in sc if 'ft_' + name in r]
            if v: s['ft_' + name] = {'n': len(v), 'medianAbsFt': st.median(abs(x) for x in v), 'medianSignedFt': st.median(v)}
    return s


def categories(cases):
    keys = list(cases[0]['tags'].keys()) if cases else []
    out = [('all', 'all')]
    for k in keys:
        for v in sorted({c['tags'][k] for c in cases}): out.append((k, v))
    return out


def score(rows, cats, sides):
    table = {}
    for k, v in cats:
        for side in sides:
            rs = [r for r in rows if r['side'] == side and (k == 'all' or r['tags'][k] == v)]
            table[(k, v, side)] = summarize(rs)
    return table


# ---------- formatting ----------
def pct(x, d=1): return '-' if x is None else f'{x:.{d}f}%'
def ci(t, d=1, mul=1): return '' if not t or t[0] is None else f' [{t[0] * mul:.{d}f}, {t[1] * mul:.{d}f}]'
def rate(s, k):
    if not s.get('traced'): return '-'
    return f"{s[k]}/{s['traced']} ({100 * s[k] / s['traced']:.0f}%{ci(s[k + 'CI'], 0, 100)})"


def md_tables(table, cats, sides, title=''):
    L = []
    if title: L.append(f'## {title}\n')
    L.append('Area: app main building against the fixed reference. Rates over traced roofs, Wilson 95%% intervals; median with property-bootstrap 95%% interval. "thin" = fewer than %d cases with a reference.\n' % THIN)
    L.append('| Category | Split | Cases (reviewed) | Traced | Refused | Median abs | Bias (median signed) | Within 3% | Within 5% | Within 10% | Over 20% | Within 10% incl. refused |')
    L.append('|---|---|---|---|---|---|---|---|---|---|---|---|')
    for k, v in cats:
        for side in sides:
            s = table[(k, v, side)]
            if not s['cases']: continue
            name = 'all' if k == 'all' else f'{k}: {v}'
            thin = ' thin' if s['cases'] < THIN else ''
            if not s['traced']:
                L.append(f"| {name} | {side} | {s['cases']} ({s['reviewed']}){thin} | 0 | {s['refused']} | - | - | - | - | - | - | - |"); continue
            inc = f"{s['within10']}/{s['traced'] + s['refused']}"
            L.append(f"| {name} | {side} | {s['cases']} ({s['reviewed']}){thin} | {s['traced']} | {s['refused']}{' +' + str(s['notRun']) + ' not run' if s['notRun'] else ''} | {pct(s['medianAbsPct'])}{ci(s['medianAbsCI'])} | {s['biasPct']:+.1f}% | {rate(s, 'within3')} | {rate(s, 'within5')} | {rate(s, 'within10')} | {rate(s, 'over20')} | {inc} |")
    L.append('\nPitch and lines (traced roofs where the reference prints the value; feet, median absolute error, n in brackets):\n')
    L.append('| Category | Split | Pitch /12 (exact) | Eave ft | Rake ft | Ridge+hip ft | Valley ft |')
    L.append('|---|---|---|---|---|---|---|')
    for k, v in cats:
        for side in sides:
            s = table[(k, v, side)]
            if not s.get('traced'): continue
            name = 'all' if k == 'all' else f'{k}: {v}'
            p = s.get('pitch'); pc = f"{p['medianAbs12']:.1f} ({p['exact']}/{p['n']})" if p else '-'
            fl = [(f"{s['ft_' + n]['medianAbsFt']:.0f} ({s['ft_' + n]['n']})" if s.get('ft_' + n) else '-') for n, _ in LINES]
            L.append(f'| {name} | {side} | {pc} | ' + ' | '.join(fl) + ' |')
    return '\n'.join(L) + '\n'


def compare(ta, tb, cats, sides):
    """Per category: change in median abs % and in the within-10% rate; 'worse beyond noise' when the intervals do not overlap."""
    out = []
    for k, v in cats:
        for side in sides:
            a, b = ta[(k, v, side)], tb[(k, v, side)]
            if not a.get('traced') or not b.get('traced'): continue
            verdict = []
            if not overlap(a['medianAbsCI'], b['medianAbsCI']): verdict.append('median ' + ('worse' if b['medianAbsPct'] > a['medianAbsPct'] else 'better') + ' beyond noise')
            ra, rb = a['within10CI'], b['within10CI']
            if not overlap(ra, rb): verdict.append('within-10% ' + ('worse' if b['within10'] / b['traced'] < a['within10'] / a['traced'] else 'better') + ' beyond noise')
            out.append({'category': 'all' if k == 'all' else f'{k}: {v}', 'side': side, 'a': a, 'b': b, 'dMedian': b['medianAbsPct'] - a['medianAbsPct'],
                        'dWithin10': 100 * (b['within10'] / b['traced'] - a['within10'] / a['traced']), 'dRefused': b['refused'] - a['refused'], 'verdict': '; '.join(verdict) or 'within noise'})
    return out


def md_compare(rows, la, lb):
    L = [f'## {lb} against {la}\n', '| Category | Split | Cases | Median abs A -> B [B interval] | Change | Within 10% A -> B [B interval] | Change | Refused A -> B | Verdict |', '|---|---|---|---|---|---|---|---|---|']
    for r in rows:
        a, b = r['a'], r['b']
        L.append(f"| {r['category']} | {r['side']} | {b['cases']} | {pct(a['medianAbsPct'])} -> {pct(b['medianAbsPct'])}{ci(b['medianAbsCI'])} | {r['dMedian']:+.1f} pts | {100 * a['within10'] / a['traced']:.0f}% -> {100 * b['within10'] / b['traced']:.0f}%{ci(b['within10CI'], 0, 100)} | {r['dWithin10']:+.0f} pts | {a['refused']} -> {b['refused']} | {r['verdict']} |")
    return '\n'.join(L) + '\n'


def jsonable(table):
    return {f'{k}={v}|{side}': s for (k, v, side), s in table.items()}


def main(argv):
    def opt(name, default=None):
        return argv[argv.index(name) + 1] if name in argv else default
    eval_dir = opt('--eval-dir', DEFAULT_EVAL); ref = opt('--ref', 'measurement'); holdout = '--holdout' in argv
    if ref not in ('measurement', 'adjuster'): raise SystemExit('--ref measurement|adjuster')
    runs = [argv[argv.index('--compare') + 1], argv[argv.index('--compare') + 2]] if '--compare' in argv else [argv[0]]
    man, cases, answers = load_eval(eval_dir, holdout, runs)
    sides = SIDES if holdout else ('development',)
    cats = categories(cases)
    tables = [score([case_row(c, answers[c['id']], read_result(r, c['slug']), ref) for c in cases], cats, sides) for r in runs]
    head = f"# Roof evaluation by category ({ref} reference)\n\nManifest `{man['manifestSha256'][:16]}`, rules `{man['rulesVersion']}`, holdout list `{man['split']['holdoutSha256'][:16]}`. Runs: {', '.join(os.path.basename(os.path.normpath(r)) for r in runs)}.\n\n"
    if len(runs) == 2:
        rows = compare(tables[0], tables[1], cats, sides); text = head + md_compare(rows, *[os.path.basename(os.path.normpath(r)) for r in runs])
    else:
        text = head + md_tables(tables[0], cats, sides)
    if opt('--md'): open(opt('--md'), 'w').write(text)
    if opt('--json'): json.dump({'manifestSha256': man['manifestSha256'], 'ref': ref, 'runs': runs, 'tables': [jsonable(t) for t in tables]}, open(opt('--json'), 'w'), indent=1)
    print(text)


if __name__ == '__main__':
    main(sys.argv[1:])
