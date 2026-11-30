// node --test organization/evals/promptfoo/  (no promptfoo install needed)
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import { configModels, baseUrls } from './config-models.mjs';
import { CASES, RANK_SYSTEM, rankPrompt } from '../../review-cases.mjs';
import { v1, v2, tests, contract, verdict, V2_RULE } from './review-cases.pf.mjs';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const config = fs.readFileSync(path.join(HERE, 'promptfooconfig.yaml'), 'utf8');

test('the config lists only free/ models, 4 to 6 of them, all on the APInex endpoint', () => {
  const models = configModels(config);
  assert.ok(models.length >= 4 && models.length <= 6, `models: ${models}`);
  for (const m of models) assert.match(m, /^free\//);
  assert.deepEqual([...new Set(baseUrls(config))], ['https://api.apinex.bond/v1']);
});
test('the free/ check catches a paid or foreign provider', () => {
  const evil = config.replace('openai:chat:free/glm-5.3', 'openai:chat:glm-5.3').replace('  - id: openai:chat:free/qwen-3.8-max', '  - anthropic:messages:claude-x');
  const models = configModels(evil);
  assert.ok(models.includes('glm-5.3') && models.includes('anthropic:messages:claude-x'));
  assert.ok(models.some((m) => !m.startsWith('free/')));
});
test('sharing is off and calls are paced under 24 per minute', () => {
  assert.match(config, /^sharing:\s*false/m);
  const conc = Number(config.match(/maxConcurrency:\s*(\d+)/)[1]), delay = Number(config.match(/delay:\s*(\d+)/)[1]);
  assert.equal(conc, 1); assert.ok(60000 / delay < 24, `delay ${delay}`);
});
test('v1 is exactly the lab prompt; v2 changes only the added rule; tests carry no answer key', () => {
  for (const c of CASES) {
    const [s1, u1] = v1({ vars: { case: c.id } }), [, u2] = v2({ vars: { case: c.id } });
    assert.equal(s1.content, RANK_SYSTEM); assert.equal(u1.content, rankPrompt(c));
    assert.equal(u2.content.replace(' ' + V2_RULE, ''), u1.content); assert.notEqual(u2.content, u1.content);
  }
  const t = tests(); assert.equal(t.length, CASES.length);
  for (const x of t) assert.deepEqual(Object.keys(x.vars), ['case']);
});
test('assertions follow the lab pass rule', () => {
  const seeded = CASES.find((c) => c.bad), control = CASES.find((c) => !c.bad);
  const ctx = (c) => ({ vars: { case: c.id } });
  assert.equal(verdict(JSON.stringify({ defect: true, line: seeded.bad[0], corrected: 'x' }), ctx(seeded)).pass, true);
  assert.equal(verdict(JSON.stringify({ defect: true, line: seeded.bad[0] + 1, corrected: 'x' }), ctx(seeded)).pass, false);
  assert.equal(verdict('```json\n{"defect":false,"line":null,"corrected":null}\n```', ctx(control)).pass, true);
  assert.equal(verdict('{"defect":true,"line":3,"corrected":"y"}', ctx(control)).pass, false);
  assert.equal(contract('{"defect":false,"line":null,"corrected":null}').pass, true);
  assert.equal(contract('{"defect":"no"}').pass, false);
  assert.equal(contract('not json').pass, false);
});
