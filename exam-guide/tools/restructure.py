"""Split the guide into chapter parts for restructurer agents, join their output back, and check for lost answers.

Usage:
  python3 tools/restructure.py split [--max 480]   -> rounds/restructure/in/*.md + manifest.json + jobs_restructure.json
  python3 tools/restructure.py join                -> guide/p*.md rebuilt from rounds/restructure/out (backup kept)
  python3 tools/restructure.py check <old_txt> <new_txt>  -> Florida-key answers whose numbers vanished
"""
import json, os, re, sys, glob, shutil, csv

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RS = os.path.join(ROOT, 'rounds', 'restructure')
sys.path.insert(0, os.path.join(ROOT, 'tools'))


def chapters(text):
    """Split a p-file into chunks that each start at a '# ' heading."""
    parts, cur = [], []
    for line in text.splitlines(keepends=True):
        if line.startswith('# ') and cur:
            parts.append(''.join(cur))
            cur = []
        cur.append(line)
    if cur:
        parts.append(''.join(cur))
    return parts


def split_big(chunk, limit):
    """Split a chapter at '## ' headings into pieces of at most about `limit` lines."""
    lines = chunk.splitlines(keepends=True)
    if len(lines) <= limit:
        return [chunk]
    pieces, cur = [], []
    for line in lines:
        if line.startswith('## ') and len(cur) >= limit * 0.5:
            pieces.append(''.join(cur))
            cur = []
        cur.append(line)
    if cur:
        pieces.append(''.join(cur))
    return pieces


def split(limit):
    from jobs import prompt
    os.makedirs(os.path.join(RS, 'in'), exist_ok=True)
    os.makedirs(os.path.join(RS, 'out'), exist_ok=True)
    manifest, jobs = [], []
    for p in sorted(glob.glob(os.path.join(ROOT, 'guide', 'p[0-9].md'))):
        for chunk in chapters(open(p, encoding='utf-8').read()):
            m = re.match(r'# (\d+)\.', chunk)
            ch = int(m.group(1)) if m else 99
            pieces = split_big(chunk, limit)
            for i, piece in enumerate(pieces):
                part = f'ch{ch:02d}' + (chr(ord('a') + i) if len(pieces) > 1 else '')
                open(os.path.join(RS, 'in', part + '.md'), 'w', encoding='utf-8').write(piece)
                manifest.append({'pfile': os.path.basename(p), 'part': part, 'continuation': i > 0})
                note = (' This is a CONTINUATION part of the chapter: it has no "# " heading, so do not add one; '
                        'start with its "## " sections.' if i > 0 else '')
                n = f'rs-{part}'
                jobs.append({'name': n, 'role': 'restructurer', 'model': 'opus', 'desc': f'restructure {part}',
                             'timeout_s': 3600, 'out': f'rounds/restructure/out/{part}.json',
                             'prompt': prompt(n, 'restructurer', 'restructure',
                                              f'Part: {part}. Input rounds/restructure/in/{part}.md, output '
                                              f'rounds/restructure/out/{part}.md.{note} When done also write '
                                              f'rounds/restructure/out/{part}.json as {{"in_items": N, "out_rows": M}}.')})
    json.dump(manifest, open(os.path.join(RS, 'manifest.json'), 'w'), indent=1)
    json.dump(jobs, open(os.path.join(RS, 'jobs_restructure.json'), 'w'), indent=1)
    print('parts', len(manifest))


def join():
    manifest = json.load(open(os.path.join(RS, 'manifest.json')))
    missing = [m['part'] for m in manifest if not os.path.exists(os.path.join(RS, 'out', m['part'] + '.md'))]
    if missing:
        sys.exit(f'missing output parts: {missing}')
    bak = os.path.join(RS, 'guide_before')
    if not os.path.exists(bak):
        shutil.copytree(os.path.join(ROOT, 'guide'), bak)
    by_file = {}
    for m in manifest:
        txt = open(os.path.join(RS, 'out', m['part'] + '.md'), encoding='utf-8').read().strip('\n') + '\n\n'
        by_file.setdefault(m['pfile'], []).append(txt)
    for pf, parts in by_file.items():
        open(os.path.join(ROOT, 'guide', pf), 'w', encoding='utf-8').write(''.join(parts))
        print(pf, sum(p.count('\n') for p in parts), 'lines')


NUM = re.compile(r'\d+(?:[./]\d+)?')


def check(old_txt, new_txt):
    """Florida-deck keys whose numbers all appear in the old guide but not in the new one."""
    old = open(old_txt, encoding='utf-8').read()
    new = open(new_txt, encoding='utf-8').read()
    lost = []
    rows = list(csv.DictReader(open(os.path.join(ROOT, 'rounds', 'cache', 'fl_keys.tsv'), encoding='utf-8'),
                               delimiter='\t'))
    tested = 0
    for r in rows:
        nums = NUM.findall(r['key'])
        if not nums:
            continue
        pats = [re.compile(r'(?<![\d./])' + re.escape(n) + r'(?![\d/])') for n in nums]
        if all(p.search(old) for p in pats):
            tested += 1
            if not all(p.search(new) for p in pats):
                lost.append({'q': r['q'], 'key': r['key']})
    print(f'keys with numbers found in old guide: {tested}; lost in new: {len(lost)}')
    for x in lost[:60]:
        print(' -', x['q'][:80], '=>', x['key'])


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'split':
        split(int(sys.argv[sys.argv.index('--max') + 1]) if '--max' in sys.argv else 480)
    elif cmd == 'join':
        join()
    elif cmd == 'check':
        check(sys.argv[2], sys.argv[3])
