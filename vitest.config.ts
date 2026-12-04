import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	resolve: {
		alias: {
			'@biomejs/runtime/plugin': fileURLToPath(new URL('./tests/harness/runtime-stub.ts', import.meta.url)),
		},
	},
	test: {
		include: ['tests/**/*.test.ts'],
		exclude: ['tests/.tmp/**', '**/node_modules/**'],
		globalSetup: ['tests/harness/global-setup.ts'],
		testTimeout: 120_000,
		hookTimeout: 600_000,
		pool: 'forks',
		// TL_COVERAGE=1: Node-side coverage of src (pure modules, factory, CLI); merged with the
		// in-Biome coverage by tools/coverage.ts.
		coverage: {
			enabled: process.env.TL_COVERAGE === '1',
			provider: 'istanbul',
			include: ['src/**/*.ts'],
			exclude: ['src/entries/**'],
			reporter: ['json'],
			reportsDirectory: 'coverage/node',
		},
	},
});
