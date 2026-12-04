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
		globalSetup: ['tests/harness/global-setup.ts'],
		testTimeout: 120_000,
		hookTimeout: 600_000,
		pool: 'forks',
	},
});
