# Changelog

## 0.1.1

- Docs and CLI used the unscoped package name; the published package is `@g07cha/biome-plugin-testing-library`.
  Fixed the preset and rule specifiers in the README and rule docs, the factory import path written by `migrate`,
  and the `biome-ignore` category written by `migrate-comments` in package mode.

## 0.1.0

First beta. Requires `@biomejs/biome >=2.6.10 <2.7.0` (the JS plugin API is a developer preview).

- All 29 rules of `eslint-plugin-testing-library` (baseline `6f5c603`), reimplemented on Biome's CST and
  semantic model. Every parseable upstream test case passes: diagnostics match message and start/end position,
  and fix output matches after formatting.
- Package mode: `biome-manifest.json` with the `dom`, `angular`, `react`, `vue`, `svelte` and `marko` presets, one
  rule per file, and option variants `noDomImport.<framework>` / `awaitAsyncEvents.allModules`.
- Configured mode: `createRules()` with ESLint-shaped rule entries, shared settings and `fixKind`.
- `biome-plugin-testing-library migrate` and `migrate-comments` CLI commands.
- Source-text triggers: rules are skipped in files that don't mention any name they can report on (~30 %
  faster on real-world test files).
- Real-world differential against upstream ESLint on 8,756 Testing Library files from 109 open-source
  repositories (`tools/real-world/run.ts`): 0 rule crashes, 107,813 matching diagnostics, 15 reported only by
  this plugin and 1,228 only by upstream, all intended and documented in the rule notes (bindings resolved
  instead of names: several render results, renamed `act` imports, a local `userEvent` variable).
