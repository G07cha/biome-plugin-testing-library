# Biome plugin behaviours this project relies on

Re-confirmed on Biome **2.6.10** / `@biomejs/runtime@2.6.10` (Phase 0). Package tests
(`tests/package.test.ts`) assert the ones marked ★ on every CI run.

| #     | Behaviour                                                                                                                    | 2.6.10   |
| ----- | ---------------------------------------------------------------------------------------------------------------------------- | -------- |
| V1    | Several `export const x = defineRule()` (incl. destructured `export const { a, b } = f()`) register under their export names | ✅       |
| V2/V3 | Plugins import relative and absolute paths; `@biomejs/runtime/plugin` is provided by Biome (no `node_modules` needed)        | ✅       |
| V18 ★ | Plugin module evaluated once per linted file (module state resets per file)                                                  | ✅       |
| V22   | JSON reporter positions are 1-based line/column; end column is exclusive, like ESLint                                        | ✅       |
| V25 ★ | Multi-kind `ast()` query visits in source pre-order, root first; state persists within a file                                | ✅       |
| V26   | Files with syntax errors: plugins don't run → 126 upstream cases are `invalid-js`                                            | ✅ (126) |
| V31   | `ast(...kinds, { semantic: true })` provides `ctx.model`                                                                     | ✅       |
| —     | `lint --write --unsafe` applies plugin token mutations (`IDENT` tokens with arbitrary text) to a fix point                   | ✅       |
| —     | `linter.rules.preset: "none"` replaces the deprecated `recommended: false`                                                   | ✅       |
| —     | `@biomejs/runtime/plugin` throws when imported outside Biome → Node unit tests alias it to `tests/harness/runtime-stub.ts`   | ✅       |

Pilot (`no-await-sync-queries`) on 2.6.10: **240/240** lint cases (message + start + end),
**134/134** fixes after formatting (1/134 byte-exact), 7 `invalid-js`.
