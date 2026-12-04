# biome-plugin-testing-library

[Testing Library](https://testing-library.com/) lint rules for [Biome](https://biomejs.dev/): all 29 rules of
[`eslint-plugin-testing-library`](https://github.com/testing-library/eslint-plugin-testing-library), reimplemented
natively on Biome's syntax tree and semantic model.

- **Same behaviour as upstream.** Every rule replays upstream's full test suite (17,191 cases) through the real
  Biome CLI. Diagnostics must match message, start and end position exactly, and autofix output must match after
  formatting. Reviewed differences are listed on each rule's page.
- **Same presets.** `dom`, `angular`, `react`, `vue`, `svelte` and `marko`, with upstream's options and severities.
- **Same configuration shape.** Rule options and shared settings (`utils-module`, `custom-renders`,
  `custom-queries`) are configured exactly as in ESLint.

> [!NOTE]
> Biome's JavaScript plugin API is a developer preview. This package is `0.x` and pinned to the Biome versions it
> is tested against (`@biomejs/biome >=2.6.10 <2.7.0`).

## Install

```sh
npm install --save-dev @biomejs/biome biome-plugin-testing-library
```

## Package mode

Use a preset (or individual rules) straight from the package. Rules run with upstream's preset options and no
shared settings, so Testing Library imports are detected by name ("Aggressive Reporting", as upstream does without
settings).

```jsonc
// biome.json
{
	"plugins": [
		{
			"path": "biome-plugin-testing-library/presets/react",
			"includes": ["**/*.{test,spec}.{js,jsx,ts,tsx}", "**/__tests__/**"]
		}
	]
}
```

Presets: `presets/dom`, `presets/angular`, `presets/react`, `presets/vue`, `presets/svelte`, `presets/marko`.
Single rules: `biome-plugin-testing-library/<ruleName>`, e.g. `biome-plugin-testing-library/noNodeAccess`. A few
preset entries carry upstream options and are published as variants: `noDomImport.<framework>` and
`awaitAsyncEvents.allModules`.

Suppress a diagnostic with the package rule name:

```js
// biome-ignore lint/plugin/biome-plugin-testing-library/noNodeAccess: reason
```

## Configured mode

For rule options, severities or shared settings, create a plugin file that calls `createRules()` and point Biome at
it. Biome resolves plugin imports by path, so import the factory from `node_modules` by relative path:

```ts
// testing-library.biome.ts
import { createRules } from './node_modules/biome-plugin-testing-library/dist/factory.js';

export const { awaitAsyncEvents, awaitAsyncQueries, noDebuggingUtils, noNodeAccess, preferScreenQueries } = createRules(
	{
		preset: 'react',
		settings: {
			'testing-library/utils-module': 'test-utils',
			'testing-library/custom-renders': ['renderWithProviders'],
		},
		rules: {
			'await-async-events': ['error', { eventModule: ['fireEvent', 'userEvent'] }],
			'no-debugging-utils': 'error',
			'no-node-access': ['error', { allowContainerFirstChild: true }],
		},
	},
);
```

```jsonc
// biome.json
{ "plugins": [{ "path": "./testing-library.biome.ts", "includes": ["**/*.test.tsx"] }] }
```

- Only the **exported** rules run. Destructure the ones you want (all enabled rules are returned).
- `rules` keys accept upstream names (`no-node-access`, `testing-library/no-node-access`) and Biome names
  (`noNodeAccess`). Values use ESLint's shape: `severity` or `[severity, ...options]`, where severity is
  `'error' | 'warn' | 'off' | 2 | 1 | 0` (or Biome's `'information'`).
- `messageSuffix: false` drops the ` (testing-library/<rule>)` suffix from messages. It is on by default because Biome
  doesn't show plugin rule names in diagnostics yet.
- `fixKind: 'safe'` makes fixes apply with `biome lint --write`. By default they are unsafe (`--write --unsafe`),
  since every fix changes runtime behaviour.
- One configured file shares per-file analysis between its rules, so it is also the fastest setup for large repos.
  Biome's JS plugin runtime is still young: see [docs/performance.md](docs/performance.md) before rolling this out
  on a large codebase.

Suppress with the exported name: `// biome-ignore lint/plugin/noNodeAccess: reason`.

## Migrating from ESLint

See [docs/migrating-from-eslint.md](docs/migrating-from-eslint.md). In short:

```sh
npx biome-plugin-testing-library migrate --file src/App.test.tsx         # writes testing-library.biome.ts
npx biome-plugin-testing-library migrate-comments --mode configured src  # eslint-disable → biome-ignore
```

## Rules

<!-- rules:start -->
| Rule                                                                            | Upstream                          | Presets     | Fix |
| ------------------------------------------------------------------------------- | --------------------------------- | ----------- | --- |
| [`awaitAsyncEvents`](docs/rules/await-async-events.md)                          | `await-async-events`              | D A R V S M | 🔧  |
| [`awaitAsyncQueries`](docs/rules/await-async-queries.md)                        | `await-async-queries`             | D A R V S M | 🔧  |
| [`awaitAsyncUtils`](docs/rules/await-async-utils.md)                            | `await-async-utils`               | D A R V S M | 🔧  |
| [`consistentDataTestid`](docs/rules/consistent-data-testid.md)                  | `consistent-data-testid`          | —           |     |
| [`noAwaitSyncEvents`](docs/rules/no-await-sync-events.md)                       | `no-await-sync-events`            | D A R       |     |
| [`noAwaitSyncQueries`](docs/rules/no-await-sync-queries.md)                     | `no-await-sync-queries`           | D A R V S M | 🔧  |
| [`noContainer`](docs/rules/no-container.md)                                     | `no-container`                    | A R V S M   |     |
| [`noDebuggingUtils`](docs/rules/no-debugging-utils.md)                          | `no-debugging-utils`              | A R V S M   |     |
| [`noDomImport`](docs/rules/no-dom-import.md)                                    | `no-dom-import`                   | A R V S M   | 🔧  |
| [`noGlobalRegexpFlagInQuery`](docs/rules/no-global-regexp-flag-in-query.md)     | `no-global-regexp-flag-in-query`  | D A R V S M | 🔧  |
| [`noManualCleanup`](docs/rules/no-manual-cleanup.md)                            | `no-manual-cleanup`               | R V S       |     |
| [`noNodeAccess`](docs/rules/no-node-access.md)                                  | `no-node-access`                  | D A R V S M |     |
| [`noPromiseInFireEvent`](docs/rules/no-promise-in-fire-event.md)                | `no-promise-in-fire-event`        | D A R V S M |     |
| [`noRenderInLifecycle`](docs/rules/no-render-in-lifecycle.md)                   | `no-render-in-lifecycle`          | A R V S M   |     |
| [`noTestIdQueries`](docs/rules/no-test-id-queries.md)                           | `no-test-id-queries`              | —           |     |
| [`noUnnecessaryAct`](docs/rules/no-unnecessary-act.md)                          | `no-unnecessary-act`              | R M         |     |
| [`noWaitForMultipleAssertions`](docs/rules/no-wait-for-multiple-assertions.md)  | `no-wait-for-multiple-assertions` | D A R V S M | 🔧  |
| [`noWaitForSideEffects`](docs/rules/no-wait-for-side-effects.md)                | `no-wait-for-side-effects`        | D A R V S M | 🔧  |
| [`noWaitForSnapshot`](docs/rules/no-wait-for-snapshot.md)                       | `no-wait-for-snapshot`            | D A R V S M |     |
| [`preferExplicitAssert`](docs/rules/prefer-explicit-assert.md)                  | `prefer-explicit-assert`          | —           |     |
| [`preferFindBy`](docs/rules/prefer-find-by.md)                                  | `prefer-find-by`                  | D A R V S M | 🔧  |
| [`preferImplicitAssert`](docs/rules/prefer-implicit-assert.md)                  | `prefer-implicit-assert`          | —           |     |
| [`preferPresenceQueries`](docs/rules/prefer-presence-queries.md)                | `prefer-presence-queries`         | D A R V S M | 🔧  |
| [`preferQueryByDisappearance`](docs/rules/prefer-query-by-disappearance.md)     | `prefer-query-by-disappearance`   | D A R V S M |     |
| [`preferQueryMatchers`](docs/rules/prefer-query-matchers.md)                    | `prefer-query-matchers`           | —           |     |
| [`preferScreenQueries`](docs/rules/prefer-screen-queries.md)                    | `prefer-screen-queries`           | D A R V S M |     |
| [`preferUserEvent`](docs/rules/prefer-user-event.md)                            | `prefer-user-event`               | —           |     |
| [`preferUserEventSetup`](docs/rules/prefer-user-event-setup.md)                 | `prefer-user-event-setup`         | —           |     |
| [`renderResultNamingConvention`](docs/rules/render-result-naming-convention.md) | `render-result-naming-convention` | A R V S M   |     |

Presets: **D**om, **A**ngular, **R**eact, **V**ue, **S**velte, **M**arko. 🔧 unsafe fix.
<!-- rules:end -->

## Differences from ESLint

- Rules identify Testing Library utilities through **bindings** (what an identifier is declared as), not through
  names collected while traversing the file. Shadowed names, hoisted declarations and aliases are handled more
  precisely. Where this changes a result, the rule page lists it under "Biome notes".
- Files Biome can't parse aren't linted by plugins (126 upstream test cases use syntax Biome rejects).
- Fixes are unsafe by default (see above).
- Messages end with ` (testing-library/<rule>)` until Biome shows plugin rule names.

## Development

See [docs/developing-rules.md](docs/developing-rules.md).

## License

MIT. Rule behaviour, messages and documentation are derived from
[eslint-plugin-testing-library](https://github.com/testing-library/eslint-plugin-testing-library) (MIT).
