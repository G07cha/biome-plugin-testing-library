# Migrating from eslint-plugin-testing-library

Every rule, option, setting and preset of `eslint-plugin-testing-library` exists in this plugin with the same
behaviour, so migration is mostly configuration.

## 1. Pick a mode

| You use…                                                                               | Use                                                                            |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| A preset (`flat/react`, `plugin:testing-library/react`, …) without options or settings | **Package mode**: `"plugins": ["biome-plugin-testing-library/presets/react"]`  |
| Rule options, custom severities or `testing-library/*` settings                        | **Configured mode**: a `testing-library.biome.ts` file calling `createRules()` |

Both are described in the [README](../README.md).

## 2. Generate the configured-mode file

Let ESLint resolve the configuration that applies to one of your test files, then convert it:

```sh
npx biome-plugin-testing-library migrate --file src/App.test.tsx
```

This runs `npx eslint --print-config src/App.test.tsx` and writes `testing-library.biome.ts` with every enabled
`testing-library/*` rule, its options and the shared settings. If different test files use different
configurations, run it once per configuration with `--out <file>` and add each file to `biome.json` with its own
`includes`. Without ESLint installed, save the printed config and pass `--config print-config.json`.

Add the printed `plugins` entry to `biome.json`, and remove `eslint-plugin-testing-library` from the ESLint config.

## 3. Convert suppression comments

```sh
npx biome-plugin-testing-library migrate-comments --mode configured src   # or --mode package [--preset react]
```

| ESLint                                                                             | Biome                                                  |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `// eslint-disable-next-line testing-library/x -- why`                             | `// biome-ignore lint/plugin/<x>: why`                 |
| `code; // eslint-disable-line testing-library/x`                                   | `// biome-ignore lint/plugin/<x>: …` on the line above |
| `/* eslint-disable testing-library/x */` before any code, never re-enabled         | `// biome-ignore-all lint/plugin/<x>: …`               |
| `/* eslint-disable testing-library/x */` … `/* eslint-enable testing-library/x */` | `// biome-ignore-start …` … `// biome-ignore-end …`    |

Directives mixing testing-library rules with other rules keep the other rules in the ESLint comment. Directives
without a rule list (`/* eslint-disable */`) are reported and left alone. Use `--dry-run` to preview.

Rule names in suppressions depend on the mode:

- package mode: `lint/plugin/biome-plugin-testing-library/<ruleName>`, where `<ruleName>` is the variant for
  rules your preset configures with options (`noDomImport.react`, `awaitAsyncEvents.allModules`; pass `--preset`)
- configured mode: `lint/plugin/<exportName>`

## Rule names

<!-- rule-names:start -->
| ESLint (`testing-library/…`)      | Biome export / package rule                                                | Package variants                                                                                                                                  |
| --------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `await-async-events`              | [`awaitAsyncEvents`](rules/await-async-events.md)                          | `awaitAsyncEvents.allModules` (vue, svelte, marko)                                                                                                |
| `await-async-queries`             | [`awaitAsyncQueries`](rules/await-async-queries.md)                        |                                                                                                                                                   |
| `await-async-utils`               | [`awaitAsyncUtils`](rules/await-async-utils.md)                            |                                                                                                                                                   |
| `consistent-data-testid`          | [`consistentDataTestid`](rules/consistent-data-testid.md)                  |                                                                                                                                                   |
| `no-await-sync-events`            | [`noAwaitSyncEvents`](rules/no-await-sync-events.md)                       |                                                                                                                                                   |
| `no-await-sync-queries`           | [`noAwaitSyncQueries`](rules/no-await-sync-queries.md)                     |                                                                                                                                                   |
| `no-container`                    | [`noContainer`](rules/no-container.md)                                     |                                                                                                                                                   |
| `no-debugging-utils`              | [`noDebuggingUtils`](rules/no-debugging-utils.md)                          |                                                                                                                                                   |
| `no-dom-import`                   | [`noDomImport`](rules/no-dom-import.md)                                    | `noDomImport.angular` (angular), `noDomImport.react` (react), `noDomImport.vue` (vue), `noDomImport.svelte` (svelte), `noDomImport.marko` (marko) |
| `no-global-regexp-flag-in-query`  | [`noGlobalRegexpFlagInQuery`](rules/no-global-regexp-flag-in-query.md)     |                                                                                                                                                   |
| `no-manual-cleanup`               | [`noManualCleanup`](rules/no-manual-cleanup.md)                            |                                                                                                                                                   |
| `no-node-access`                  | [`noNodeAccess`](rules/no-node-access.md)                                  |                                                                                                                                                   |
| `no-promise-in-fire-event`        | [`noPromiseInFireEvent`](rules/no-promise-in-fire-event.md)                |                                                                                                                                                   |
| `no-render-in-lifecycle`          | [`noRenderInLifecycle`](rules/no-render-in-lifecycle.md)                   |                                                                                                                                                   |
| `no-test-id-queries`              | [`noTestIdQueries`](rules/no-test-id-queries.md)                           |                                                                                                                                                   |
| `no-unnecessary-act`              | [`noUnnecessaryAct`](rules/no-unnecessary-act.md)                          |                                                                                                                                                   |
| `no-wait-for-multiple-assertions` | [`noWaitForMultipleAssertions`](rules/no-wait-for-multiple-assertions.md)  |                                                                                                                                                   |
| `no-wait-for-side-effects`        | [`noWaitForSideEffects`](rules/no-wait-for-side-effects.md)                |                                                                                                                                                   |
| `no-wait-for-snapshot`            | [`noWaitForSnapshot`](rules/no-wait-for-snapshot.md)                       |                                                                                                                                                   |
| `prefer-explicit-assert`          | [`preferExplicitAssert`](rules/prefer-explicit-assert.md)                  |                                                                                                                                                   |
| `prefer-find-by`                  | [`preferFindBy`](rules/prefer-find-by.md)                                  |                                                                                                                                                   |
| `prefer-implicit-assert`          | [`preferImplicitAssert`](rules/prefer-implicit-assert.md)                  |                                                                                                                                                   |
| `prefer-presence-queries`         | [`preferPresenceQueries`](rules/prefer-presence-queries.md)                |                                                                                                                                                   |
| `prefer-query-by-disappearance`   | [`preferQueryByDisappearance`](rules/prefer-query-by-disappearance.md)     |                                                                                                                                                   |
| `prefer-query-matchers`           | [`preferQueryMatchers`](rules/prefer-query-matchers.md)                    |                                                                                                                                                   |
| `prefer-screen-queries`           | [`preferScreenQueries`](rules/prefer-screen-queries.md)                    |                                                                                                                                                   |
| `prefer-user-event`               | [`preferUserEvent`](rules/prefer-user-event.md)                            |                                                                                                                                                   |
| `prefer-user-event-setup`         | [`preferUserEventSetup`](rules/prefer-user-event-setup.md)                 |                                                                                                                                                   |
| `render-result-naming-convention` | [`renderResultNamingConvention`](rules/render-result-naming-convention.md) |                                                                                                                                                   |
<!-- rule-names:end -->

## Behaviour differences

- **Binding-based detection.** Upstream tracks names while traversing a file; this plugin resolves identifiers
  through their declarations. Shadowed variables, declarations after use and aliases are handled more precisely.
  Rule pages list any result that differs under "Biome notes".
- **Unparsable files.** Biome plugins don't run on files with syntax errors.
- **Fixes are unsafe by default.** Apply them with `biome lint --write --unsafe`, or set `fixKind: 'safe'` in
  configured mode for ESLint-like `--fix` behaviour with `biome lint --write`.
- **Messages** keep upstream's wording and end with ` (testing-library/<rule>)`, since Biome doesn't display plugin
  rule names yet. Configured mode can turn this off with `messageSuffix: false`.
- **No per-rule severity in `biome.json`.** Severity is part of each published rule (upstream preset severity) or set
  in configured mode.
