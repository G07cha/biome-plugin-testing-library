# biome-plugin-testing-library

[Testing Library](https://testing-library.com/) lint rules ported to [Biome](https://biomejs.dev/)

> [!NOTE]
> Biome's JavaScript plugin API is a developer preview. This package is `0.x` and pinned to the Biome versions it
> is tested against (`@biomejs/biome >=2.6.10 <2.7.0`). No compatibility promised with newer versions.

## Install

```sh
npm install --save-dev @biomejs/biome @g07cha/biome-plugin-testing-library
```

## Getting started

### Use a preset

```jsonc
// biome.json
{
	"plugins": [
		{
			"path": "@g07cha/biome-plugin-testing-library/presets/react",
			"includes": ["**/*.{test,spec}.{js,jsx,ts,tsx}", "**/__tests__/**"]
		}
	]
}
```

Available presets: `presets/dom`, `presets/angular`, `presets/react`, `presets/vue`, `presets/svelte`, `presets/marko`.
Single rules: `@g07cha/biome-plugin-testing-library/<ruleName>`, e.g. `@g07cha/biome-plugin-testing-library/noNodeAccess`. A few
preset entries carry upstream options and are published as variants: `noDomImport.<framework>` and
`awaitAsyncEvents.allModules`.

## Configured mode

For rule options, severities or shared settings, create a plugin file that calls `createRules()` and point Biome at
it. Biome resolves plugin imports by path, so import the factory from `node_modules` by relative path:

```ts
// testing-library.biome.ts
import { createRules } from './node_modules/@g07cha/biome-plugin-testing-library/dist/factory.js';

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

## Migrating from ESLint

See [docs/migrating-from-eslint.md](docs/migrating-from-eslint.md). In short:

```sh
npx biome-plugin-testing-library migrate --file src/App.test.tsx         # writes testing-library.biome.ts
npx biome-plugin-testing-library migrate-comments --mode configured src  # convert eslint-disable comments to biome-ignore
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

## Development

See [docs/developing-rules.md](docs/developing-rules.md).

## License

MIT. Rule behaviour, messages and documentation are derived from
[eslint-plugin-testing-library](https://github.com/testing-library/eslint-plugin-testing-library) (MIT).
