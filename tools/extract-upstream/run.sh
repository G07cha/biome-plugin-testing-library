#!/usr/bin/env bash
# Extract upstream RuleTester cases + golden results into tests/fixtures/upstream/.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
export UPSTREAM_DIR="${UPSTREAM_DIR:-$(cd "$REPO/../eslint-plugin-testing-library" && pwd)}"
export EXTRACT_OUT="${EXTRACT_OUT:-$REPO/tests/fixtures/upstream}"
export UPSTREAM_COMMIT="$(git -C "$UPSTREAM_DIR" rev-parse --short HEAD)"
cd "$UPSTREAM_DIR"
"$UPSTREAM_DIR/node_modules/.bin/vitest" run --config "$HERE/vitest.extract.config.mjs" --passWithNoTests "$@"
node "$HERE/stats.mjs" "$EXTRACT_OUT"
