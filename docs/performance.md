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
- Plugin modules are evaluated once per worker thread and reused (V18), but every rule still pays a root visit
  and node dispatch per file, and in package mode every rule file builds its own per-file `FileContext`. A rule
  that skips the file still costs ~0.45–0.7 ms per file (`pnpm bench:rules`), so 22 separate rule files cost
  more than the whole native lint before any rule logic runs.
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
- **Configured mode** runs all rules in one plugin, so they share one `FileContext` per file instead of building
  one per rule file: it is about 40 % faster than package mode. Prefer it for large repositories, and scope the plugin to test files with `includes`.

## Regression gate

`pnpm bench` fails when either ratio regresses more than 25 % over `tools/bench-baseline.json` (re-record with
`node tools/bench.ts --record` after an intentional change). `pnpm bench:rules` and
`biome lint --profile-rules` show per-rule costs.

## Measured: where the per-rule cost goes

Minimal probe plugins on 800 generated test files (Biome 2.6.10, ms per file above Biome alone; wall clock with
Biome's default thread pool):

| Plugin                                                                  | ms/file |
| ----------------------------------------------------------------------- | ------- |
| Root visit only (with source text, the import scan or a semantic model) | ≤ 0.06  |
| Every `JS_CALL_EXPRESSION` dispatched to JS, filtered there             | 0.20    |
| The same filter as ``grit('`waitFor($args)`')``                         | 0.23    |
| Every `JS_AWAIT_EXPRESSION` dispatched to JS, filtered for `waitFor`    | 0.10    |
| The same filter as a `grit()` pattern                                   | 0.22    |
| `noManualCleanup` (root visit only)                                     | 0.13    |
| `noDebuggingUtils`, skipped by its triggers in every file               | 0.37    |
| `preferFindBy`                                                          | 2.98    |

- Modules load once per worker thread, so on small file sets the load (~23 KB bundle) shows up as a per-file
  cost: `noManualCleanup` measures 0.24 ms/file on 100 files and 0.13 on 800.
- A rule pays for every node of its visited kinds even in files its triggers skip, since a rule can't stop
  Biome's dispatch for the rest of a file.
- `grit()` queries (available in 2.6.10) filter nodes natively, but matching the pattern over the whole file costs more
  than dispatching the candidates to JS. Rule cost is dominated by the analysis of real matches (`preferFindBy`:
  ~97 %), which a native filter can't remove. The plugin keeps `ast()` queries.

Upstream asks that would change the picture: U5 (one bundle per preset with per-export names), a way for a rule to
skip the rest of a file from its root visit (stops dispatch for trigger-skipped rules), and U1 (node ranges).
