#!/usr/bin/env python3
"""Tests for score_by_category.py on made-up data.  python3 -I bench/eval/score_by_category_test.py"""
import importlib.util, json, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('sbc', os.path.join(HERE, 'score_by_category.py')); S = importlib.util.module_from_spec(spec); spec.loader.exec_module(S)
passed = 0


def t(name):
    def wrap(fn):
        global passed
        fn(); passed += 1; print('ok  ', name)
    return wrap


@t('Wilson interval matches the textbook values')
def _():
    lo, hi = S.wilson(8, 10); assert abs(lo - 0.4902) < 1e-3 and abs(hi - 0.9433) < 1e-3, (lo, hi)
    lo, hi = S.wilson(0, 12); assert lo == 0 and abs(hi - 0.2425) < 1e-3, (lo, hi)
    assert S.wilson(0, 0) == (None, None)


@t('bootstrap interval brackets the median and is reproducible')
def _():
    v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
    a = S.bootstrap_median(v); assert a[0] <= 6 <= a[1] and a == S.bootstrap_median(v)
    assert S.bootstrap_median([4.0]) == (4.0, 4.0) and S.bootstrap_median([]) == (None, None)


def mkcase(i, side, tags, slug=None):
    return {'id': i, 'slug': slug or i.lower(), 'labSplit': side, 'split': 'dev' if side == 'development' else 'holdout', 'tags': tags, 'reviewStatus': 'hand-transcribed' if i.endswith('1') else 'script-read'}


def meas(main, pitch=6, ft=None):
    return {'measurement': {'mainSqft': main, 'pitch': pitch, 'ft': ft or {'eave': 100, 'rake': 50, 'ridge': 30, 'hip': None, 'valley': 0}}, 'adjusterWhole': {'sketchSqft': main * 1.1}}


def result(sloped, pitch=6, by=None):
    return {'now': {'main': {'sloped': sloped, 'predominant': pitch, 'byType': by or {'eave': 110, 'rake': 50, 'ridge': 30, 'hip': 5, 'valley': 4}}}}


@t('case rows: scored, refused, not run, no reference; lines only where the reference prints them, printed zero counts')
def _():
    c = mkcase('A1', 'development', {'roofType': 'hip'})
    r = S.case_row(c, meas(2000), result(2100, 7)); assert r['state'] == 'scored' and abs(r['areaPct'] - 5) < 1e-9 and r['pitchErr'] == 1
    assert r['ft_eave'] == 10 and r['ft_rake'] == 0 and 'ft_ridge+hip' not in r and r['ft_valley'] == 4
    assert S.case_row(c, meas(2000), {'error': 'no building'})['state'] == 'refused'
    assert S.case_row(c, meas(2000), {'now': {'main': None}})['state'] == 'refused'
    assert S.case_row(c, meas(2000), None)['state'] == 'not-run'
    assert S.case_row(c, {'measurement': None}, result(1))['state'] == 'no-reference'
    ra = S.case_row(c, meas(2000), result(2200), 'adjuster'); assert abs(ra['areaPct']) < 1e-9 and 'pitchErr' not in ra


@t('summary: rates over traced roofs, refusals separate and counted as misses in the incl. column')
def _():
    c = mkcase('A1', 'development', {'k': 'x'})
    rows = [S.case_row(c, meas(1000), result(1000 * (1 + e / 100))) for e in (1, -2, 4, 8, 25)] + [S.case_row(c, meas(1000), {'error': 'x'})] + [S.case_row(c, {'measurement': None}, None)]
    s = S.summarize(rows)
    assert s['cases'] == 6 and s['traced'] == 5 and s['refused'] == 1
    assert (s['within3'], s['within5'], s['within10'], s['over20']) == (2, 3, 4, 1)
    assert abs(s['medianAbsPct'] - 4) < 1e-9 and abs(s['biasPct'] - 4) < 1e-9
    assert s['within10InclRefusedCI'] == S.wilson(4, 6) and s['within10CI'] == S.wilson(4, 5)


def make_eval(tmp, holdout_ok=True):
    ev = os.path.join(tmp, 'eval'); os.makedirs(ev)
    cases = [mkcase('D%02d' % i, 'development', {'roofType': 'hip' if i % 2 else 'gable'}) for i in range(1, 21)] + [mkcase('H%02d' % i, 'holdout', {'roofType': 'hip'}) for i in range(1, 6)]
    man = {'manifestSha256': 'm' * 64, 'rulesVersion': 'test', 'split': {'holdoutSha256': 'h' * 64}, 'cases': cases}
    json.dump(man, open(os.path.join(ev, 'manifest.json'), 'w'))
    json.dump({'schema': 'roof-eval-answers-v1', 'side': 'development', 'manifestSha256': 'm' * 64, 'answers': {c['id']: meas(2000) for c in cases if c['labSplit'] == 'development'}}, open(os.path.join(ev, 'dev-answers.json'), 'w'))
    with open(os.path.join(ev, 'holdout-answers.json'), 'w') as fh:
        fh.write(json.dumps({'schema': 'roof-eval-answers-v1', 'side': 'holdout', 'manifestSha256': 'm' * 64, 'answers': {c['id']: meas(2000) for c in cases if c['labSplit'] == 'holdout'}}) if holdout_ok else 'NOT JSON: must never be opened in development scoring')
    return ev, cases


def make_run(tmp, name, err_of):
    d = os.path.join(tmp, name); os.makedirs(d)
    for i in range(1, 21):
        json.dump(result(2000 * (1 + err_of(i) / 100)), open(os.path.join(d, 'd%02d.json' % i), 'w'))
    for i in range(1, 6): json.dump(result(2000), open(os.path.join(d, 'h%02d.json' % i), 'w'))
    return d


def run(args, env=None):
    e = {k: v for k, v in os.environ.items() if k not in ('CI', 'GITHUB_ACTIONS', 'ROOF_EVAL_HOLDOUT_OWNER')}; e.update(env or {})
    return subprocess.run([sys.executable, '-I', os.path.join(HERE, 'score_by_category.py')] + args, capture_output=True, text=True, env=e)


@t('development scoring never opens the holdout answers; holdout needs the owner switch and is refused under CI')
def _():
    tmp = tempfile.mkdtemp()
    try:
        ev, _ = make_eval(tmp, holdout_ok=False); a = make_run(tmp, 'runA', lambda i: 2)
        p = run([a, '--eval-dir', ev]); assert p.returncode == 0, p.stderr
        assert '| all | development | 20 (2) | 20 | 0 |' in p.stdout and 'holdout |' not in p.stdout
        p = run([a, '--eval-dir', ev, '--holdout']); assert p.returncode != 0 and 'owner only' in p.stderr
        p = run([a, '--eval-dir', ev, '--holdout'], {'ROOF_EVAL_HOLDOUT_OWNER': '1', 'GITHUB_ACTIONS': 'true'}); assert p.returncode != 0 and 'never read under CI' in p.stderr
        assert not os.path.exists(os.path.join(ev, 'holdout-access.log'))
    finally: shutil.rmtree(tmp)


@t('owner holdout scoring is logged; answers built for another manifest are refused')
def _():
    tmp = tempfile.mkdtemp()
    try:
        ev, _ = make_eval(tmp); a = make_run(tmp, 'runA', lambda i: 2)
        p = run([a, '--eval-dir', ev, '--holdout'], {'ROOF_EVAL_HOLDOUT_OWNER': '1'}); assert p.returncode == 0, p.stderr
        assert '| all | holdout | 5 (1) thin | 5 |' in p.stdout and len(open(os.path.join(ev, 'holdout-access.log')).read().splitlines()) == 1
        d = json.load(open(os.path.join(ev, 'dev-answers.json'))); d['manifestSha256'] = 'x' * 64; json.dump(d, open(os.path.join(ev, 'dev-answers.json'), 'w'))
        p = run([a, '--eval-dir', ev]); assert p.returncode != 0 and 'another manifest' in p.stderr
    finally: shutil.rmtree(tmp)


@t('compare: a clearly worse run is "worse beyond noise", a re-run of the same numbers is within noise')
def _():
    tmp = tempfile.mkdtemp()
    try:
        ev, _ = make_eval(tmp)
        a = make_run(tmp, 'runA', lambda i: [1, -1, 2, -2, 0.5][i % 5]); b = make_run(tmp, 'runB', lambda i: [15, -18, 22, -25, 30][i % 5]); a2 = make_run(tmp, 'runA2', lambda i: [1, -1, 2, -2, 0.5][i % 5])
        p = run(['--compare', a, b, '--eval-dir', ev]); assert p.returncode == 0, p.stderr
        line = [l for l in p.stdout.splitlines() if l.startswith('| all |')][0]; assert 'median worse beyond noise' in line and 'within-10% worse beyond noise' in line, line
        p = run(['--compare', a, a2, '--eval-dir', ev]); line = [l for l in p.stdout.splitlines() if l.startswith('| all |')][0]; assert 'within noise' in line and 'beyond' not in line, line
        # a category with no traced roofs in one run is left out rather than compared
        man, cases, answers = S.load_eval(ev)
        ta = S.score([S.case_row(c, answers[c['id']], S.read_result(a, c['slug'])) for c in cases], S.categories(cases), ('development',))
        tb = S.score([S.case_row(c, answers[c['id']], {'error': 'x'}) for c in cases], S.categories(cases), ('development',))
        assert S.compare(ta, tb, S.categories(cases), ('development',)) == []
    finally: shutil.rmtree(tmp)


print(f'\n{passed} passed')
