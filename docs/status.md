# Status: 0.1.0 (pre-release)

Snapshot as of 2026-12-04, commit `a2f6988`. All plan phases (0–7) are implemented and committed; only the
publish of `0.1.0` is outstanding.

## Parity and quality

- All 29 rules of `eslint-plugin-testing-library` (baseline `6f5c603`). Every parseable upstream test case
  passes: message, start/end position and fix output.
- Test suite: 17,765 tests passing.
- Coverage (Node and in-Biome hits merged): 99.87 % statements, 99.85 % branches, 100 % functions, 99.92 % lines.
  The CI gate is 96.8 / 92.3 / 99.3 / 96.8.
- Green: generated-files check, `tsc`, `biome check`, build, per-rule size budget (35 KB), package tests
  (npm and pnpm layouts) and the performance regression gate.

## Real-world differential

`node tools/real-world/run.ts --repos=210` ran upstream ESLint and this plugin (configured mode, all 29 rules)
on the same files: 8,756 Testing Library files from 109 open-source repositories (the other 101 failed to clone
or have no such files).

| Result                       | Count   |
| ---------------------------- | ------- |
| Rule crashes                 | 0       |
| Matching diagnostics         | 107,813 |
| Reported only by this plugin | 15      |
| Reported only by upstream    | 1,228   |

Both sides ignore `eslint-disable` comments. Columns are compared in UTF-16 units. All remaining differences are
intended and described in the rule docs:

- `prefer-user-event-setup` (1,228, upstream only): upstream reports calls on a local variable named
  `userEvent` (e.g. `let userEvent = userEventLib.setup()`) as if it were the import.
- `no-container` (12, plugin only): every render result in the file is tracked, not only the last one.
- `no-unnecessary-act` (2, plugin only): a renamed import (`act as actHook`) is resolved.
- `prefer-screen-queries` (1, plugin only): "safe" queries (destructured from a render with `container`) are
  decided per binding, not per name for the whole file.

`no-container` matches upstream's name-based tracking (in traversal order) as a fallback to bindings, which
closed 168 former upstream-only reports.

## Performance

| Setup (100 generated test files, ~300 lines each) | Time   | vs. Biome alone |
| ------------------------------------------------- | ------ | --------------- |
| Biome, recommended rules, no plugin               | 114 ms | 1×              |
| Package mode, `presets/react` (22 rules)          | ~4.8 s | ~42×            |
| Configured mode, the same 22 rules                | ~2.8 s | ~24×            |
| ESLint + upstream plugin, all 29 rules            | ~2.6 s | —               |

On the real-world sample, Biome (configured mode, all 29 rules) took ~61 s and ESLint ~58 s. Source-text
triggers brought Biome down from ~86 s: a rule is skipped in files that don't spell any name it can report on
(`waitFor`, `fireEvent`, `beforeEach`, …). The generated benchmark files use nearly every API in every file, so it
barely moves there. The plan's budget of 1.5× Biome's own lint is not reachable with Biome 2.6's JS plugin runtime
(interpreter without JIT, a root visit and node dispatch per rule file per file, no node ranges); see [performance.md](performance.md). The
CI gate is regression-based (25 % over `tools/bench-baseline.json`).

Per-rule cost on the bench corpus (`pnpm bench:rules`, ms per file, each rule alone, baseline 0.65), where every
trigger is present:

| Rule                       | ms   | Rule                         | ms   |
| -------------------------- | ---- | ---------------------------- | ---- |
| preferFindBy               | 3.55 | preferScreenQueries          | 1.35 |
| preferQueryByDisappearance | 2.85 | noWaitForSnapshot            | 1.15 |
| awaitAsyncUtils            | 2.80 | noNodeAccess                 | 1.05 |
| awaitAsyncEvents           | 2.65 | noUnnecessaryAct             | 0.95 |
| preferPresenceQueries      | 2.50 | noWaitForSideEffects         | 0.90 |
| noPromiseInFireEvent       | 2.40 | noDebuggingUtils             | 0.75 |
| noRenderInLifecycle        | 2.40 | renderResultNamingConvention | 0.75 |
| awaitAsyncQueries          | 1.75 | noAwaitSyncEvents            | 0.70 |
| noContainer                | 1.50 | noWaitForMultipleAssertions  | 0.65 |
| noGlobalRegexpFlagInQuery  | 1.35 | noAwaitSyncQueries           | 0.60 |
| noDomImport.react          | 0.45 | noManualCleanup              | 0.45 |

## Open before 0.1.0 is published

1. Add a git remote and the `repository` field in `package.json`.
2. Create an `npm` environment with an `NPM_TOKEN` secret in the GitHub repository.
3. Push `main` and tag `v0.1.0`; the release workflow publishes with provenance under the `beta` dist-tag and
   creates the GitHub release ([releasing.md](releasing.md)).
