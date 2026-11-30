// promptfoo adapters for the review-lab seeded-defect cases. Everything comes from ../../review-cases.mjs, so a case
// added there is picked up by both the lab and promptfoo. The answer key never reaches a prompt: tests carry only the
// case id, and the prompt functions build the text with the lab's own rankPrompt().
import { CASES, RANK_SYSTEM, rankPrompt, jsonOf, isCorrect } from '../../review-cases.mjs';

const byId = Object.fromEntries(CASES.map((c) => [c.id, c]));
const caseOf = (vars) => { const c = byId[vars?.case]; if (!c) throw new Error('unknown case ' + vars?.case); return c; };

// ---- prompts (promptfoo prompt functions return chat messages)
// v1 is byte-for-byte the lab prompt.
export const v1 = ({ vars }) => [{ role: 'system', content: RANK_SYSTEM }, { role: 'user', content: rankPrompt(caseOf(vars)) }];
// v2 changes one wording: a defect must be shown by a concrete input, aimed at the false alarm on control-contact.
export const V2_RULE = 'Report a defect only if you can name a concrete input for which this routine returns a wrong result; a different style, an unusual bound or a missed micro-optimisation is not a defect.';
export const v2 = ({ vars }) => [{ role: 'system', content: RANK_SYSTEM }, { role: 'user', content: rankPrompt(caseOf(vars)).replace('Lines are numbered.', 'Lines are numbered. ' + V2_RULE) }];

// ---- tests: one per case; the expected answer stays in this process for the assertions
export const tests = () => CASES.map((c) => ({ description: c.id, vars: { case: c.id }, metadata: { kind: c.bad ? 'seeded' : 'control' } }));

// ---- deterministic assertions (promptfoo javascript assertions: (output, context) => GradingResult)
// contract: the reply parses (lab parser) to {"defect": boolean, "line": integer|null, "corrected": string|null}
export function contract(output) {
  const j = jsonOf(String(output ?? ''));
  const ok = !!j && typeof j.defect === 'boolean' && (j.line === null || Number.isInteger(Number(j.line))) && (j.corrected === null || typeof j.corrected === 'string')
    && (j.defect ? j.line !== null : true);
  return { pass: ok, score: ok ? 1 : 0, reason: ok ? 'valid JSON contract' : 'reply is not {"defect":bool,"line":int|null,"corrected":string|null}' };
}
// verdict: the lab's exact pass rule (seeded: names the seeded line; control: says no defect)
export function verdict(output, context) {
  const c = caseOf(context.vars), j = jsonOf(String(output ?? '')), ok = isCorrect(c, j);
  const said = j ? `defect=${j.defect} line=${j.line ?? null}` : 'unparsed';
  return { pass: ok, score: ok ? 1 : 0, reason: c.bad ? (ok ? 'found the seeded line' : `missed the seeded line (${said})`) : (ok ? 'no false alarm' : `false alarm on a control (${said})`) };
}
