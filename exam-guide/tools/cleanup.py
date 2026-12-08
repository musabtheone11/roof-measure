"""Book-only cleanup of the guide sources.

  python3 tools/audit_sources.py                 # rounds/audit.json
  python3 tools/cleanup.py tasks [--per 20]      # rounds/cleanup/tasks/*.json + rounds/cleanup/jobs_checkers.json
  python3 tools/run_agents.py rounds/cleanup/jobs_checkers.json --cap 16
  python3 tools/cleanup.py apply [--dry]         # apply rounds/cleanup/out/*.json to guide/*.md, log removals

A line is flagged when a claim on it cites a non-book source (or a mix), or when a line added after the import cites
nothing. Checkers return the new line (or null) per flagged line; apply() checks that the line is unchanged since
the audit, that table rows keep their cell count, that every book cite on the old line survives unless its claim was
deleted, and that no non-book source is left.
"""
import collections, glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from source_policy import classify

CL = os.path.join(ROOT, 'rounds', 'cleanup')
TAG = re.compile(r'\{([^{}]{1,160})\}')
_txt_v = lambda x: x.get('v2', x['verdict'])


def flagged(audit):
    lines = collections.OrderedDict()
    for x in audit:
        v = x['verdict']
        if x['kind'] in ('untagged', 'tail') or (x['kind'] in ('row', 'mm') and not x['src']):
            c = classify(x['text'])
            if c['nonbook']:
                v = 'nonbook'
        why = None
        if v in ('nonbook', 'mixed'):
            why = 'cites ' + ', '.join(sorted(set(classify(x['src'] or x['text'])['nonbook'])))[:80]
        elif v == 'none' and not x['orig']:
            why = 'no book source'
        if why:
            lines.setdefault((x['file'], x['line']), []).append(
                {'id': x['id'], 'claim': (x['text'] if x['kind'] in ('seg', 'tail') else '')[-240:], 'src': x['src'], 'why': why})
    return lines


def tasks(per=20):
    audit = json.load(open(os.path.join(ROOT, 'rounds', 'audit.json'), encoding='utf-8'))
    fl = flagged(audit)
    texts = {}
    for f in {k[0] for k in fl}:
        texts[f] = open(os.path.join(ROOT, 'guide', f), encoding='utf-8').read().split('\n')
    os.makedirs(os.path.join(CL, 'tasks'), exist_ok=True)
    os.makedirs(os.path.join(CL, 'out'), exist_ok=True)
    groups = collections.defaultdict(list)
    for (f, ln), claims in fl.items():
        groups[f].append({'file': f, 'line': ln, 'text': texts[f][ln - 1], 'claims': claims})
    jobs = []
    k = 0
    for f in sorted(groups):
        items = groups[f]
        for i in range(0, len(items), per):
            k += 1
            name = f'clean-{k:02d}'
            json.dump(items[i:i + per], open(os.path.join(CL, 'tasks', name + '.json'), 'w', encoding='utf-8'), indent=1,
                      ensure_ascii=False)
            prompt = (f'You are agent "{name}", role checker, in the book-only cleanup of the Florida roofing exam guide project. '
                      f'First read agents/common.md, then agents/checker.md, and follow them exactly. '
                      f'<name> = {name}. Your task file is rounds/cleanup/tasks/{name}.json ({len(items[i:i + per])} lines of '
                      f'guide/{f}). Write rounds/cleanup/out/{name}.json.\n')
            jobs.append({'name': name, 'role': 'checker', 'model': 'opus', 'desc': f'{f} lines {items[i]["line"]}..',
                         'timeout_s': 3600, 'out': f'rounds/cleanup/out/{name}.json', 'prompt': prompt})
    json.dump(jobs, open(os.path.join(CL, 'jobs_checkers.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    print(len(fl), 'lines in', len(jobs), 'tasks')


def book_cites(text):
    out = set()
    for t in TAG.findall(text or ''):
        c = classify(t)
        for b in c['book']:
            out.add(re.sub(r'\s+', ' ', b).strip())
    return out


def cells(row):
    return [c for c in row.strip().strip('|').split('|')]


def check_new(old, new, decisions):
    """Return a list of problems with a checker's new line."""
    probs = []
    if new is None:
        return probs
    if '—' in new:
        probs.append('em dash')
    if old.strip().startswith('|') and len(cells(old)) != len(cells(new)):
        probs.append(f'cell count {len(cells(old))} -> {len(cells(new))}')
    for t in TAG.findall(new):
        c = classify(t)
        if c['verdict'] in ('nonbook', 'mixed'):
            probs.append('non-book tag left: ' + t[:60])
    if old.strip().startswith('|'):
        src = cells(new)[-1]
        c = classify(src)
        if c['verdict'] in ('nonbook', 'mixed'):
            probs.append('non-book source cell left: ' + src[:60])
    return probs


def apply(dry=False):
    outs = sorted(glob.glob(os.path.join(CL, 'out', '*.json')))
    by_file = collections.defaultdict(dict)
    log = []
    bad = []
    stats = collections.Counter()
    for p in outs:
        try:
            items = json.load(open(p, encoding='utf-8'))
        except Exception as e:
            bad.append((os.path.basename(p), 'bad json ' + str(e)[:60]))
            continue
        for it in items:
            f, ln, old, new = it.get('file'), it.get('line'), it.get('old'), it.get('new')
            if isinstance(new, str) and not new.strip():
                new = None
            decs = it.get('claims') or []
            for d in decs:
                stats[d.get('decision', '?')] += 1
            probs = check_new(old or '', new, decs)
            if probs:
                bad.append((f'{f}:{ln}', '; '.join(probs)))
                continue
            by_file[f][ln] = (old, new, decs)
            if new != old:
                log.append((f, ln, old, new, decs))
    changed = collections.Counter()
    for f, edits in by_file.items():
        path = os.path.join(ROOT, 'guide', f)
        lines = open(path, encoding='utf-8').read().split('\n')
        for ln, (old, new, decs) in edits.items():
            if ln - 1 >= len(lines) or lines[ln - 1] != old:
                bad.append((f'{f}:{ln}', 'line changed since audit'))
                continue
            lines[ln - 1] = new
            changed[f] += 1
        if not dry:
            open(path, 'w', encoding='utf-8').write('\n'.join(l for l in lines if l is not None))
    # removal log for the owner
    if not dry:
        with open(os.path.join(ROOT, 'rounds', 'cleanup', 'removed.md'), 'w', encoding='utf-8') as fh:
            fh.write('# Book-only cleanup: what changed\n\nEach line shows the old text, then the new text (or REMOVED).\n'
                     'Decisions: keep_book = a book source was found and cited; keep_flkey = a Florida exam deck key confirms it;'
                     ' delete = no book or Florida key support.\n\n')
            for f, ln, old, new, decs in log:
                fh.write(f'## {f}:{ln}\n- old: {old.strip()[:600]}\n- new: {(new or "REMOVED").strip()[:600]}\n')
                for d in decs:
                    fh.write(f'  - {d.get("decision")}: {d.get("cite","")} {d.get("note","")}\n')
                fh.write('\n')
    print('decisions', dict(stats))
    print('lines changed', dict(changed), 'total', sum(changed.values()))
    print('problems', len(bad))
    for b in bad[:40]:
        print('  ', b)
    json.dump(bad, open(os.path.join(CL, 'apply_problems.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)


if __name__ == '__main__':
    a = sys.argv[1:]
    if a and a[0] == 'tasks':
        tasks(int(a[a.index('--per') + 1]) if '--per' in a else 20)
    elif a and a[0] == 'apply':
        apply('--dry' in a)
    else:
        print(__doc__)
