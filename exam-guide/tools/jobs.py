"""Build job files for tools/run_agents.py.

  python3 tools/jobs.py init r1                 # rounds/r1/ folders + frozen guide.txt (copy of out/guide.txt)
  python3 tools/jobs.py scouts r1               # rounds/r1/jobs_scouts.json from SCOUT_SLICES
  python3 tools/jobs.py miners r1 plan.json     # plan.json: [{"name","assign"}]
  python3 tools/jobs.py takers r1               # one taker per open source in rounds/r1/sources_open.json
  python3 tools/jobs.py verify r1 [--per 45]    # split facts/fixes/disputes/1-in-5 off-scope into verifier tasks
  python3 tools/jobs.py editors r1              # one editor per guide/pN.md
"""
import json, os, sys, glob, random, re, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from source_policy import classify, is_fl_deck

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL = {'scout': 'sonnet', 'taker': 'sonnet', 'miner': 'opus', 'verifier': 'opus', 'editor': 'opus'}

SCOUT_SLICES = [
    'Florida CCC roofing exam prep: free sample questions and practice pages from any prep vendor (open-exam-prep Florida pages, Florida-specific decks)',
    'California C-39 roofing exam (CSLB) practice questions and study guides',
    'Arizona (ROC) and Nevada roofing contractor exam practice questions',
    'North Carolina, Louisiana and Texas roofing contractor exam practice questions',
    'Utah, NASCLA, Georgia, South Carolina, Alabama, Mississippi, Tennessee, Oregon, Washington roofing or specialty contractor exams',
    'OSHA 10-hour construction quizzes and tests with answer keys (falls, ladders, scaffolds, electrical, struck-by, caught-in)',
    'OSHA 30-hour construction quizzes, OSHA Harwood (Susan Harwood) grant training materials with answer keys, OSHA outreach tests',
    'NRCA ProCert, IIBEC (RRC, RRO, RWC, CDT) sample exams and study questions',
    'Manufacturer certification and training quizzes: GAF, Owens Corning, CertainTeed, Carlisle, Holcim/Elevate, Johns Manville, Firestone, Sika Sarnafil, Tremco',
    'Textbook chapter quizzes: construction materials and methods, carpentry and roofing chapters (Goodheart-Willcox, Pearson, Delmar), trade school roofing courses',
    'Quizlet, Cram and StudyStack decks that open without login: roofing, Florida Building Code, waterproofing, sheet metal',
    'Brainscape, ProProfs, Wayground/Quizizz roofing and construction safety quizzes',
    'Sheet metal (SMACNA), sealant and below-grade waterproofing quizzes and apprenticeship tests',
    'Construction estimating and math quizzes (roof area, pitch, squares, board feet, Walkers estimating), contractor business-trade math',
    'Florida Building Code and ICC exam prep free samples: FBC chapter 15, HVHZ, roof drains (FBC 1502 and 1503), wind loads, test protocols',
]


def rd(r):
    return os.path.join(ROOT, 'rounds', r)


def prompt(name, role, r, extra):
    return (f'You are agent "{name}", role {role}, round {r} of the Florida roofing exam guide project. '
            f'First read agents/common.md, then agents/{role}.md, and follow them exactly. '
            f'Use <round> = {r} and <name> = {name} in every path.\n\nYOUR ASSIGNMENT:\n{extra}\n')


def dump(r, role, jobs):
    p = os.path.join(rd(r), f'jobs_{role}s.json')
    json.dump(jobs, open(p, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    print(p, len(jobs))


def init(r):
    for d in ('results', 'facts', 'verify', 'verify_tasks', 'scouts', 'work', 'needs', 'logs'):
        os.makedirs(os.path.join(rd(r), d), exist_ok=True)
    shutil.copy(os.path.join(ROOT, 'out', 'guide.txt'), os.path.join(rd(r), 'guide.txt'))
    print('init', r, sum(1 for _ in open(os.path.join(rd(r), 'guide.txt'), encoding='utf-8')), 'guide lines')


def scouts(r):
    jobs = []
    for i, s in enumerate(SCOUT_SLICES, 1):
        n = f'{r}-scout-{i:02d}'
        jobs.append({'name': n, 'role': 'scout', 'model': MODEL['scout'], 'desc': s[:150], 'timeout_s': 2400,
                     'out': f'rounds/{r}/scouts/{n}.json', 'prompt': prompt(n, 'scout', r, s)})
    dump(r, 'scout', jobs)


def miners(r, plan):
    jobs = []
    for m in json.load(open(plan, encoding='utf-8')):
        n = m['name']
        jobs.append({'name': n, 'role': 'miner', 'model': MODEL['miner'], 'desc': m['assign'][:150], 'timeout_s': 3600,
                     'out': f'rounds/{r}/facts/{n}.json', 'prompt': prompt(n, 'miner', r, m['assign'])})
    dump(r, 'miner', jobs)


def takers(r):
    srcs = json.load(open(os.path.join(rd(r), 'sources_open.json'), encoding='utf-8'))
    jobs = []
    for i, s in enumerate(srcs, 1):
        n = f'{r}-taker-{i:02d}'
        extra = (f"Primary source: {s['url']}\nTitle: {s.get('title','')}\nNotes from the scout: {s.get('notes','')}\n"
                 f"Areas: {', '.join(s.get('areas', []))}\n"
                 + (f"Take only this part: {s['part']}\n" if s.get('part') else '')
                 + "If the primary source yields fewer than 40 new questions, use sibling pages of the same site, then up to 8 WebSearch calls for more keyed questions in the same areas.")
        jobs.append({'name': n, 'role': 'taker', 'model': MODEL['taker'], 'desc': s['url'][:150], 'timeout_s': 3600,
                     'out': f'rounds/{r}/results/{n}.json', 'prompt': prompt(n, 'taker', r, extra)})
    dump(r, 'taker', jobs)


def verify(r, per, only='', tag='verify'):
    tasks = []
    for f in (sorted(glob.glob(os.path.join(rd(r), 'facts', '*.json'))) if only != 'results' else []):
        try:
            for x in json.load(open(f, encoding='utf-8')):
                if x.get('fact') and x.get('src'):
                    tasks.append({'ref': x.get('id'), 'kind': 'fact', 'ch': x.get('ch'), 'claim': x['fact'], 'src': x['src']})
        except Exception as e:
            print('bad', f, e)
    off = []
    for f in (sorted(glob.glob(os.path.join(rd(r), 'results', '*.json'))) if only != 'facts' else []):
        try:
            rows = json.load(open(f, encoding='utf-8'))
        except Exception as e:
            print('bad', f, e)
            continue
        for x in rows:
            if not isinstance(x, dict):
                continue
            mc = (x.get('miss_class') or '').upper()[:1]
            fx = x.get('fix') if isinstance(x.get('fix'), dict) else None
            if mc in ('A', 'B') and fx and fx.get('fact'):
                # owner rule: only book sources, or a Florida roofing exam deck key, may go in the guide
                v = classify(str(fx.get('src', '')))['verdict']
                fl = is_fl_deck(x.get('url'), x.get('source'))
                if v == 'flkey' and fl:
                    tasks.append({'ref': x.get('id'), 'kind': 'fix', 'ch': fx.get('ch'), 'claim': fx['fact'], 'src': 'FL key',
                                  'question': x.get('q'), 'key': x.get('key')})
                elif v in ('book', 'mixed') or (fl and v != 'nonbook'):
                    tasks.append({'ref': x.get('id'), 'kind': 'fix', 'ch': fx.get('ch'), 'claim': fx['fact'], 'src': fx.get('src', ''),
                                  **({'question': x.get('q'), 'key': x.get('key')} if fl else {})})
            if mc == 'C':
                tasks.append({'ref': x.get('id'), 'kind': 'dispute', 'question': x.get('q'), 'key': x.get('key'),
                              'florida_rule': x.get('dispute_note', ''), 'claim': f"The key '{x.get('key')}' is wrong for Florida: {x.get('dispute_note','')}", 'src': x.get('dispute_note', '')})
            if x.get('in_scope') is False or str(x.get('in_scope')).lower() == 'false':
                off.append({'ref': x.get('id'), 'kind': 'offscope', 'question': x.get('q'), 'key': x.get('key'),
                            'offscope_source': x.get('offscope_source', ''), 'claim': f"Off-scope: comes from {x.get('offscope_source','')}", 'src': x.get('offscope_source', '')})
    random.seed(r)
    random.shuffle(off)
    tasks += off  # every off-scope label is audited (round 1 showed 25% of them were wrong)
    random.shuffle(tasks)
    k = max(1, -(-len(tasks) // per))
    jobs = []
    for i in range(k):
        n = f'{r}-{tag}-{i + 1:02d}'
        part = tasks[i::k]
        json.dump(part, open(os.path.join(rd(r), 'verify_tasks', f'{n}.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
        jobs.append({'name': n, 'role': 'verifier', 'model': MODEL['verifier'], 'desc': f'{len(part)} claims', 'timeout_s': 3600,
                     'out': f'rounds/{r}/verify/{n}.json',
                     'prompt': prompt(n, 'verifier', r, f'Your task list: rounds/{r}/verify_tasks/{n}.json ({len(part)} tasks).')})
    print('tasks', len(tasks), 'offscope audited', len(off))
    dump(r, tag, jobs)


def editors(r):
    jobs = []
    for p in sorted(glob.glob(os.path.join(ROOT, 'guide', 'p[0-9].md'))):
        b = os.path.basename(p)[:-3]
        n = f'{r}-editor-{b}'
        corr = os.path.join(rd(r), f'corrections_{b}.md')
        extra = f'File: guide/{b}.md.' + (f' Corrections file: rounds/{r}/corrections_{b}.md.' if os.path.exists(corr) else ' No corrections file this round.')
        jobs.append({'name': n, 'role': 'editor', 'model': MODEL['editor'], 'desc': f'tidy guide/{b}.md', 'timeout_s': 3600,
                     'out': f'rounds/{r}/logs/{n}.done.json', 'prompt': prompt(n, 'editor', r, extra) +
                     f'\nWhen finished, also write rounds/{r}/logs/{n}.done.json containing {{"file": "guide/{b}.md", "summary": "<your one line>"}}.'})
    dump(r, 'editor', jobs)


if __name__ == '__main__':
    cmd, r = sys.argv[1], sys.argv[2]
    if cmd == 'init':
        init(r)
    elif cmd == 'scouts':
        scouts(r)
    elif cmd == 'miners':
        miners(r, sys.argv[3])
    elif cmd == 'takers':
        takers(r)
    elif cmd == 'verify':
        per = int(sys.argv[sys.argv.index('--per') + 1]) if '--per' in sys.argv else 45
        only = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else ''
        tag = sys.argv[sys.argv.index('--tag') + 1] if '--tag' in sys.argv else 'verify'
        verify(r, per, only, tag)
    elif cmd == 'editors':
        editors(r)
