import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const source = path.join(root, 'tools', 's2geometry');
const build = path.join(root, '.devcache', 's2geometry-build');
const windows = process.platform === 'win32';

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: windows });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run('cmake', ['-S', source, '-B', build, '-DCMAKE_BUILD_TYPE=Release']);
run('cmake', ['--build', build, '--parallel', '2', ...(windows ? ['--config', 'Release'] : [])]);
run(windows ? path.join(build, 'Release', 'roof-s2-smoke.exe') : path.join(build, 'roof-s2-smoke'), []);
