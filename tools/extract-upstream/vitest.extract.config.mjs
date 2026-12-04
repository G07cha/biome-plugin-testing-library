// Runs upstream's test files with `@typescript-eslint/rule-tester` replaced by the recorder.
// Invoke through tools/extract-upstream/run.sh (sets UPSTREAM_DIR / EXTRACT_OUT).
import { fileURLToPath } from 'node:url';

const recorder = fileURLToPath(new URL('./recorder.mjs', import.meta.url));
export default {
	root: process.env.UPSTREAM_DIR,
	resolve: { alias: { '@typescript-eslint/rule-tester': recorder } },
	test: {
		include: ['tests/rules/*.test.ts', 'tests/create-testing-library-rule.test.ts'],
		setupFiles: [],
		pool: 'threads',
	},
};
