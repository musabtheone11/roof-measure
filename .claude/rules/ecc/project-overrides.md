# ECC in this repository: what applies and what wins

This project uses a trimmed copy of ECC 2.2.3 (github.com/affaan-m/ecc, commit 4adeee6, MIT, see `ECC-LICENSE`):
the common coding, review, security, testing, patterns and performance rules; the web and TypeScript/JavaScript rules
(path-scoped); the skills security-review, verification-loop, tdd-workflow, e2e-testing, browser-qa, frontend-patterns
and coding-standards; and the agents code-reviewer, security-reviewer, typescript-reviewer, e2e-runner, tdd-guide,
build-error-resolver, refactor-cleaner, performance-optimizer and doc-updater. No ECC hooks, settings or install
scripts are installed, and none may be added without the owner's go-ahead.

Where ECC guidance and this project differ, the project wins:

- **Tests:** the project's own suite is the gate: every command in `.github/workflows/tests.yml` (node `bench/*.mjs`,
  `tools/dev/*-test.mjs` browser tests, `node --test` files, Python checks). There is no coverage tool and no 80%
  coverage target; new behaviour gets a test that fails first. Use the pre-installed Chromium/Playwright as described
  in the session environment; do not run `playwright install`.
- **Commits and pull requests:** plain-sentence commit subjects (no `feat:` prefixes required), with the attribution
  trailers the session asks for. Never merge to `main` without the owner's explicit "merge".
- **Private data:** nothing from `bench/private/` (customer estimates, addresses, names, claim numbers, photos) goes into
  a commit, a test fixture, a model prompt or an external service. Fixtures are made up.
- **Secrets:** API keys and tokens (Google key, CompanyCam token, APInex key) live in the browser's localStorage or the
  environment, never in source, PDFs, logs or prompts.
- **Research:** no `gh search` porcelain (GitHub GraphQL is refused here) and no third-party scanners via `npx` without
  the owner's go-ahead.
- **Money:** prices and quantities in estimates come only from the carrier, the price list (`xactimate-prices.js`), the
  measured roof or a price the owner typed.
