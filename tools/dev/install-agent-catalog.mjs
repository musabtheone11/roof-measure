import { spawnSync } from 'node:child_process';

const marketplace = 'claude-code-workflows';
const source = 'wshobson/agents';
const verifyOnly = process.argv.includes('--verify');

function run(args, options = {}) {
  const result = spawnSync('codex', args, { encoding: 'utf8', ...options });
  if (result.error?.code === 'ENOENT') {
    throw new Error('Codex CLI is not installed. Install a current Codex CLI, then run this command again.');
  }
  if (result.status !== 0) {
    throw new Error([`codex ${args.join(' ')} failed`, result.stderr, result.stdout].filter(Boolean).join('\n').trim());
  }
  return result.stdout;
}

function listMarketplaces() {
  return run(['plugin', 'marketplace', 'list']);
}

if (!listMarketplaces().split(/\r?\n/).some((line) => line.trimStart().startsWith(marketplace))) {
  if (verifyOnly) throw new Error(`Marketplace ${marketplace} is not registered.`);
  run(['plugin', 'marketplace', 'add', source], { stdio: 'inherit' });
}

const catalog = JSON.parse(run(['plugin', 'list', '--marketplace', marketplace, '--available', '--json']));
if (!verifyOnly) {
  for (const plugin of catalog.available.filter((item) => !item.installed)) {
    process.stdout.write(`Installing ${plugin.pluginId}... `);
    run(['plugin', 'add', plugin.pluginId, '--json']);
    console.log('done');
  }
}

const finalState = JSON.parse(run(['plugin', 'list', '--marketplace', marketplace, '--available', '--json']));
const missing = finalState.available.filter((item) => !item.installed).map((item) => item.pluginId);
const disabled = finalState.installed.filter((item) => !item.enabled).map((item) => item.pluginId);
if (missing.length || disabled.length) {
  throw new Error(`Agent catalog is incomplete. Missing: ${missing.join(', ') || 'none'}. Disabled: ${disabled.join(', ') || 'none'}.`);
}

console.log(`Agent catalog ready: ${finalState.installed.length} Codex-compatible plugins installed and enabled.`);
console.log('Claude Code reads .claude/settings.json to discover the same marketplace; install the desired Claude plugin with /plugin install <name>@claude-code-workflows.');
