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
# Vendor the upstream rule docs (MIT) used by tools/generate.ts for docs/rules/*.md.
rm -f "$HERE/docs/"*.md && mkdir -p "$HERE/docs" && cp "$UPSTREAM_DIR/docs/rules/"*.md "$HERE/docs/"
echo "$UPSTREAM_COMMIT" > "$HERE/docs/UPSTREAM_COMMIT"
