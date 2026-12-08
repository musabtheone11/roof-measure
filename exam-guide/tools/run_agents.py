"""Run a batch of headless Claude Code workers in parallel.

Usage: python3 tools/run_agents.py rounds/r1/jobs_scouts.json [--cap 16]

jobs file: JSON list of {name, role, model, prompt, out, timeout_s?}
- A job whose `out` file already holds valid JSON is skipped (resume after a crash).
- Rate limits or crashes back off and retry (up to 5 tries); work is never dropped silently:
  jobs that still fail are listed in <jobs>.failed.json.
- Every worker is logged in ruflo (agent spawn + task create) and in ruflo_log.md.
"""
import json, os, subprocess, sys, time, threading, argparse, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = 'Read,Write,Edit,Grep,Glob,WebFetch,WebSearch,Bash'
RATE_WORDS = ('rate limit', 'rate_limit', '429', 'overloaded', '529', 'usage limit', 'too many requests')
LOG_LOCK = threading.Lock()
RUFLO_LOCK = threading.Lock()


def ruflo(*args):
    env = dict(os.environ, NO_PROXY='', no_proxy='', npm_config_noproxy='')
    with RUFLO_LOCK:
        try:
            subprocess.run(['npx', '-y', 'ruflo@latest', *args], cwd=os.path.join(ROOT, 'ruflo'), env=env,
                           capture_output=True, timeout=90)
        except Exception as e:  # logging must never stop the work
            print('ruflo log failed:', e, flush=True)


def textlog(line):
    with LOG_LOCK:
        with open(os.path.join(ROOT, 'ruflo_log.md'), 'a', encoding='utf-8') as f:
            f.write(line + '\n')


def out_ok(path):
    p = os.path.join(ROOT, path)
    if not os.path.exists(p):
        return False
    try:
        d = json.load(open(p, encoding='utf-8'))
        return isinstance(d, (list, dict)) and len(d) > 0
    except Exception:
        return False


def run_one(job, logdir):
    name = job['name']
    if out_ok(job['out']):
        return 'skipped'
    ruflo('agent', 'spawn', '-t', job['role'], '-n', name, '--task', job.get('desc', job['role'])[:200])
    ruflo('task', 'create', '-t', job['role'], '-d', (job.get('desc') or name)[:200], '-a', name)
    for attempt in range(1, 6):
        t0 = time.time()
        cmd = ['claude', '-p', job['prompt'], '--model', job.get('model', 'sonnet'), '--allowedTools', TOOLS,
               '--permission-mode', 'acceptEdits', '--output-format', 'json',
               '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}']
        try:
            r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=job.get('timeout_s', 3600))
            outp, err, code = r.stdout, r.stderr, r.returncode
        except subprocess.TimeoutExpired as e:
            outp, err, code = (e.stdout or b'').decode() if isinstance(e.stdout, bytes) else (e.stdout or ''), 'TIMEOUT', -9
        dur = round(time.time() - t0)
        open(os.path.join(logdir, f'{name}.try{attempt}.log'), 'w', encoding='utf-8').write(
            f'exit {code} dur {dur}s\n--- stdout\n{outp[-20000:]}\n--- stderr\n{err[-5000:]}')
        meta = {}
        try:
            meta = json.loads(outp)
        except Exception:
            pass
        if out_ok(job['out']):
            textlog(f"| {datetime.datetime.now():%Y-%m-%d %H:%M} | {name} | {job['role']} | {job.get('model','sonnet')} | ok | {dur}s | ${meta.get('total_cost_usd', 0):.2f} |")
            return 'ok'
        blob = (outp + err).lower()
        wait = 90 * attempt if any(w in blob for w in RATE_WORDS) else 20
        print(f'[{name}] try {attempt} failed (exit {code}); retry in {wait}s', flush=True)
        time.sleep(wait)
    textlog(f"| {datetime.datetime.now():%Y-%m-%d %H:%M} | {name} | {job['role']} | {job.get('model','sonnet')} | FAILED | | |")
    return 'failed'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('jobs')
    ap.add_argument('--cap', type=int, default=16)
    a = ap.parse_args()
    jobs = json.load(open(a.jobs, encoding='utf-8'))
    logdir = os.path.join(os.path.dirname(os.path.abspath(a.jobs)), 'logs')
    os.makedirs(logdir, exist_ok=True)
    res, lock = {}, threading.Lock()
    queue = list(jobs)

    def worker():
        while True:
            with lock:
                if not queue:
                    return
                j = queue.pop(0)
            st = run_one(j, logdir)
            with lock:
                res[j['name']] = st
                done = len(res)
            print(f'{datetime.datetime.now():%H:%M:%S} {j["name"]}: {st} ({done}/{len(jobs)})', flush=True)

    ts = [threading.Thread(target=worker) for _ in range(min(a.cap, len(jobs)))]
    for i, t in enumerate(ts):
        t.start()
        time.sleep(2)  # stagger starts
    for t in ts:
        t.join()
    failed = [j for j in jobs if res.get(j['name']) == 'failed']
    json.dump(failed, open(a.jobs.replace('.json', '.failed.json'), 'w'), indent=1)
    print('SUMMARY', json.dumps({k: sum(1 for v in res.values() if v == k) for k in ('ok', 'skipped', 'failed')}), flush=True)


if __name__ == '__main__':
    main()
