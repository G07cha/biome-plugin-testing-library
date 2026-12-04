# Performance

Measured on Biome 2.6.10 with `node tools/bench.ts` (100 generated React Testing Library test files of ~300 lines;
median of 5 runs after a warm-up run; Apple Silicon laptop):

| Setup                                                                         | Time   | vs. Biome without the plugin |
| ----------------------------------------------------------------------------- | ------ | ---------------------------- |
| Biome, recommended rules, no plugin                                           | 114 ms | 1×                           |
| Package mode, `presets/react` (22 rules)                                      | ~4.8 s | ~42×                         |
| Configured mode, the same 22 rules                                            | ~2.8 s | ~24×                         |
| For reference: ESLint + upstream plugin, all 29 rules (Node startup included) | ~2.6 s | —                            |

On the real-world sample (8,756 Testing Library files from 109 repositories, `tools/real-world/run.ts
--repos=210`, all 29 rules in configured mode) Biome took ~61 s and ESLint with the upstream plugin ~58 s
(~86 s before the source-text triggers below). In short: on real code, configured mode is on par with ESLint;
package mode is slower. The generated benchmark files use nearly every Testing Library API in every file, so
triggers rarely skip a rule there.

## Why

The plan's original budget (≤ 1.5× Biome's own lint time) is not reachable with Biome 2.6's JavaScript plugin
runtime:

- Plugin code runs in an embedded JavaScript interpreter without a JIT, while Biome's own rules are native Rust.
- Every plugin file is evaluated once per linted file (V18), and every rule pays a root visit per file. Rules that
  do nothing but the root visit cost ~0.3–4 ms per file each (`biome lint --profile-rules`), so 22 separate rule
  files cost more than the whole native lint before any rule logic runs.
- Every node handed to JavaScript is a fresh wrapper object, and there are no node ranges (V12): computing a
  source range walks ancestors and materialises text.

## What the plugin does about it

- Native dispatch: rules only receive the node kinds they ask for; subtree searches use `descendants()`.
- Source-text triggers: a rule that can only report when a name appears in the file (`waitFor`, `fireEvent`,
  `beforeEach`, a query's `By`, …) is skipped after the root visit when the file text contains none of them.
  Files with escapes (`\u`, `\x`, line continuations) always run every rule.
- The per-file `FileContext` skips the call-expression scan for `require()` when the source has no `require`.
- Source ranges are cached per file (child offsets per parent), matched by kind before text, and fixes derive
  token ranges from one node range.
- **Configured mode** evaluates one module per file and shares `FileContext` between rules: it is about 40 %
  faster than package mode. Prefer it for large repositories, and scope the plugin to test files with `includes`.

## Regression gate

`pnpm bench` fails when either ratio regresses more than 25 % over `tools/bench-baseline.json` (re-record with
`node tools/bench.ts --record` after an intentional change). `pnpm bench:rules` and
`biome lint --profile-rules` show per-rule costs.

Upstream asks that would change the picture: U5 (one bundle per preset with per-export names), U7 (shared
per-file cache across plugin files) and U1 (node ranges).
