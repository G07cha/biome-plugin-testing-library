# Changelog

## 0.1.0

First beta. Requires `@biomejs/biome >=2.6.10 <2.7.0` (the JS plugin API is a developer preview).

- All 29 rules of `eslint-plugin-testing-library` (baseline `6f5c603`), reimplemented on Biome's CST and
  semantic model. Every parseable upstream test case passes: diagnostics match message and start/end position,
  and fix output matches after formatting.
- Package mode: `biome-manifest.json` with the `dom`, `angular`, `react`, `vue`, `svelte` and `marko` presets, one
  rule per file, and option variants `noDomImport.<framework>` / `awaitAsyncEvents.allModules`.
- Configured mode: `createRules()` with ESLint-shaped rule entries, shared settings, `messageSuffix` and `fixKind`.
- `biome-plugin-testing-library migrate` and `migrate-comments` CLI commands.
