// Path guard for the evaluation holdout. Bench tools an agent may run call assertAgentReadable() before opening a file
// named on the command line, so the holdout answers cannot be fed to them by path, symlink or copy-with-the-same-content.
// This is a tripwire against accidental leakage, not a sandbox: anyone with a shell on the owner's machine can open the
// file. The real separation is that bench/private/ is git-ignored, so nothing in it reaches GitHub or the lab's runners.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const EVAL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'private', 'eval');
export const HOLDOUT_NAME = 'holdout-answers.json';

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };

export function isHoldoutPath(file, evalDir = EVAL_DIR) {
  const r = real(file);
  if (path.basename(r) === HOLDOUT_NAME || path.basename(file) === HOLDOUT_NAME) return true;
  return r === real(path.join(evalDir, HOLDOUT_NAME));
}

// Refuse the holdout answers by name or real path, and any JSON whose content is a holdout answer file.
export function assertAgentReadable(file, evalDir = EVAL_DIR) {
  if (isHoldoutPath(file, evalDir)) throw new Error('EVAL_HOLDOUT_REFUSED: ' + path.basename(file) + ' holds holdout answers');
  let head = '';
  try { const fd = fs.openSync(file, 'r'); const b = Buffer.alloc(4096); const n = fs.readSync(fd, b, 0, 4096, 0); fs.closeSync(fd); head = b.subarray(0, n).toString('utf8'); } catch { return file; }
  if (/"schema"\s*:\s*"roof-eval-answers-v\d+"/.test(head) && /"side"\s*:\s*"holdout"/.test(head)) throw new Error('EVAL_HOLDOUT_REFUSED: ' + path.basename(file) + ' is a holdout answer file');
  return file;
}
