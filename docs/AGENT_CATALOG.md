# Agent catalog

This repository registers [wshobson/agents](https://github.com/wshobson/agents) as the
`claude-code-workflows` marketplace. The upstream catalog is MIT licensed and currently exposes
agents, skills, and commands for Claude Code and a compatible subset of plugins for Codex.

## Codex

Install every Codex-compatible plugin exposed by the marketplace:

```bash
npm run agents:install
```

Verify an existing installation without changing it:

```bash
npm run agents:verify
```

Codex plugin installation is user-level. Run the installer once on every workstation or CI worker
that should use the catalog. Restart Codex after installing so a new session discovers the plugins.

## Claude Code

The committed `.claude/settings.json` makes the upstream marketplace known when Claude Code opens
this repository. Install only the plugins needed for a task, for example:

```text
/plugin install javascript-typescript@claude-code-workflows
/plugin install full-stack-orchestration@claude-code-workflows
/plugin install unit-testing@claude-code-workflows
/plugin install error-debugging@claude-code-workflows
```

Claude Code plugin installation is also user-level. The repository deliberately does not vendor
the upstream catalog or commit generated copies of its agents. This prevents hundreds of external
files from entering the production application and allows the marketplace to be upgraded through
the coding tool's normal plugin controls.

## Security and operating rules

- Marketplace agents do not bypass this repository's tests, review gates, or deployment policy.
- Do not give an agent API credentials in a prompt or commit credentials to the repository.
- Review generated changes exactly like human-authored changes.
- Installing a plugin does not authorize deployment, merging, spending, or destructive actions.
