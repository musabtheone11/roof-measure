#!/usr/bin/env bash
# One command: ./run.sh <outdir> [extra promptfoo eval flags, e.g. --filter-prompts v1-lab]
# Telemetry, update checks, sharing and remote generation off; state and cache kept in this folder (.promptfoo/),
# wrapped in guard.mjs (free/ only, wallet watch, cost and identity scan of the cache).
set -euo pipefail
cd "$(dirname "$0")"
out="${1:?usage: ./run.sh <outdir> [promptfoo eval flags]}"; shift
mkdir -p "$out"
export PROMPTFOO_DISABLE_TELEMETRY=1 PROMPTFOO_DISABLE_UPDATE=1 PROMPTFOO_DISABLE_SHARING=1 \
  PROMPTFOO_DISABLE_REMOTE_GENERATION=1 PROMPTFOO_DISABLE_REDTEAM_REMOTE_GENERATION=1 PROMPTFOO_DISABLE_ADAPTIVE_SCHEDULER=1 \
  PROMPTFOO_CONFIG_DIR="$PWD/.promptfoo" PROMPTFOO_CACHE_PATH="$PWD/.promptfoo/cache" \
  APINEX_API_KEY="${APINEX_API_KEY:-proxy-injected}" NODE_USE_ENV_PROXY=1
exec node --use-env-proxy guard.mjs "$out" -- node node_modules/promptfoo/dist/src/entrypoint.js eval \
  -c promptfooconfig.yaml --no-share --no-progress-bar -o "$out/results.json" -o "$out/results.html" "$@"
