"""Admission/state isolation and observable workflow contract, without credentials."""
from pathlib import Path
import re
import yaml

root = Path(__file__).resolve().parents[2]
def workflow(name):
    return yaml.load((root / '.github/workflows' / name).read_text(), Loader=yaml.BaseLoader)

cloud, monitor = workflow('roof-cloud.yml'), workflow('roof-monitor.yml')
assert [x['cron'] for x in monitor['on']['schedule']] == ['3-58/5 * * * *']
assert [x['cron'] for x in cloud['on']['schedule']] == ['7 */6 * * *', '17 4 * * 0']
assert cloud['concurrency'] == {'group': 'roof-cloud-shared-ledger', 'cancel-in-progress': 'false'}
assert monitor['concurrency'] == {'group': 'roof-monitor-generation', 'cancel-in-progress': 'false'}
assert cloud['on']['workflow_dispatch']['inputs']['work_items']['default'] == '2'
assert 'push' not in cloud['on']  # Numeric deployment verification must not admit models.
assert monitor['on']['push']['branches'] == ['main']

pins = set()
for name, doc in [('roof-cloud.yml', cloud), ('roof-monitor.yml', monitor)]:
    assert doc['permissions'] == {'contents': 'read', 'actions': 'read'}
    jobs = doc['jobs']
    expected_jobs = {'generate-review-and-retain', 'observe-pipeline', 'publish-status'}
    if name == 'roof-monitor.yml':
        expected_jobs.add('check-batch-due')
    assert set(jobs) == expected_jobs
    generation, observer, publisher = (jobs[x] for x in ['generate-review-and-retain', 'observe-pipeline', 'publish-status'])
    if name == 'roof-monitor.yml':
        assert generation['needs'] == observer['needs'] == 'check-batch-due'
        assert generation['if'] == observer['if'] == "needs.check-batch-due.outputs.run == 'true'"
        gate = jobs['check-batch-due']
        assert 'permissions' not in gate  # Inherit read-only workflow permissions.
        assert gate['outputs']['run'] == '${{ steps.admission.outputs.run }}'
        assert gate['steps'][-1]['run'].endswith('tools/dev/roof-monitor-admission.mjs')
    else:
        assert 'needs' not in observer
    assert publisher['needs'] == 'generate-review-and-retain'
    assert publisher['concurrency'] == {'group': 'roof-cloud-status-publish', 'cancel-in-progress': 'false'}
    for job in [observer, publisher]:
        assert job['permissions'] == {'contents': 'write', 'actions': 'read'}
        assert 'secrets.' not in str(job)  # Observation has no inference credential.
    assert int(observer['timeout-minutes']) <= 90
    for job in jobs.values():
        for step in job['steps']:
            if step.get('uses') == 'actions/checkout@v4':
                assert step['with']['persist-credentials'] == 'false'
                ref = step['with']['ref']
                if not ref.startswith('${{'):
                    assert re.fullmatch('[a-f0-9]{40}', ref)
                    pins.add(ref)
    cycle = next(x for x in generation['steps'] if x.get('id') == 'cycle')
    assert cycle['name'] == 'Generate cases, run the application and independently review reports'
    watch = next(x for x in observer['steps'] if '--interval-ms' in x.get('run', ''))
    assert '--interval-ms 45000' in watch['run']
    if name == 'roof-monitor.yml':
        assert 'secrets.' not in str(doc)
        assert 'bootstrap' not in str(generation)
        assert 'checkpoint' not in str(generation)
        assert 'roof-cloud-state-' not in str(doc)
        assert cycle['env']['ROOF_CLOUD_MODEL_MODE'] == 'deterministic-monitoring'
        assert cycle['env']['ROOF_CLOUD_PAID_ALLOWED'] == 'false'
        assert '--count "$BATCH_COUNT" --seed' in cycle['run']  # Sized by admission toward 100 reports per hour.
        assert cycle['env']['BATCH_COUNT'] == '${{ needs.check-batch-due.outputs.count }}'
        assert gate['outputs']['count'] == '${{ steps.admission.outputs.count }}'
        assert generation['env']['STATE_DIR'] == '.monitor-state'
        assert watch['env']['ROOF_PIPELINE_WORKFLOW'] == name
        status = next(x for x in publisher['steps'] if 'publish-status --cycle' in x.get('run', ''))
        assert status['env']['ROOF_CLOUD_PUBLIC_WORKFLOW'] == name
        assert status['env']['ROOF_CLOUD_PUBLIC_PROFILE'] == 'deterministic-monitoring'
        report = next(x for x in generation['steps'] if x.get('id') == 'reports')
        assert report['with']['retention-days'] == '7'
    else:
        assert any(' bootstrap ' in x.get('run', '') for x in generation['steps'])
        state = next(x for x in generation['steps'] if x.get('with', {}).get('name', '').startswith('roof-cloud-state-'))
        assert state['with']['retention-days'] == '90'
        assert "inputs.work_items == '8' && '16' || '4'" in cycle['env']['ROOF_CLOUD_WORK_REQUEST_LIMIT']
        assert '--work-request-limit "$ROOF_CLOUD_WORK_REQUEST_LIMIT"' in cycle['run']
assert len(pins) == 1, 'Generation and observers must execute the same reviewed runtime revision.'

# Lab jobs never get pull-request, workflow or other write scopes; only the two publishers may write contents.
for doc in (cloud, monitor):
    for job in doc['jobs'].values():
        for scope, level in job.get('permissions', {}).items():
            assert scope in ('contents', 'actions') and (level == 'read' or (scope == 'contents' and level == 'write')), (scope, level)

# Agent-authored changes: agent/<caseId> pull requests, read-only token, gate script from the base commit.
agent = workflow('agent-change-gate.yml')
assert set(agent['on']) == {'pull_request', 'pull_request_review'}
assert agent['permissions'] == {'contents': 'read', 'pull-requests': 'read'}
assert 'secrets.' not in str(agent) and 'pull_request_target' not in str(agent)
gate_job = agent['jobs']['gate']
assert set(agent['jobs']) == {'gate'} and gate_job['name'] == 'agent-change-gate' and 'permissions' not in gate_job
assert gate_job['if'] == "startsWith(github.event.pull_request.head.ref, 'agent/')"
checkouts = [x for x in gate_job['steps'] if x.get('uses') == 'actions/checkout@v4']
assert [x['with']['path'] for x in checkouts] == ['base', 'head'] and all(x['with']['persist-credentials'] == 'false' for x in checkouts)
assert checkouts[0]['with']['ref'] == '${{ github.event.pull_request.base.sha }}'
runs = [x['run'] for x in gate_job['steps'] if 'agent-change-gate.mjs' in x.get('run', '')]
assert len(runs) == 5 and all('base/tools/dev/agent-change-gate.mjs' in r for r in runs), 'The gate always runs from the base checkout.'
for needed in ['manifest --file head/agent-change.json', '--expect fail --from head --in base', '--expect pass --in head', 'suite --in head', 'approval --repo']:
    assert any(needed in r for r in runs), needed
token_steps = [x for x in gate_job['steps'] if 'GITHUB_TOKEN' in str(x.get('env', {}))]
assert len(token_steps) == 1 and 'approval' in token_steps[0]['run'], 'Only the approval read sees a token; proposed code never does.'
print('Continuous workflows: schedule, zero-inference isolation, financial lineage, exact source, observer permissions and the agent change gate pass.')
