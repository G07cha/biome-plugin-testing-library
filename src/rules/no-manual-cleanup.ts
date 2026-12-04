import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-manual-cleanup.ts
export default defineTestingLibraryRule({
	name: 'no-manual-cleanup',
	biomeName: 'noManualCleanup',
	pending: true,
	description: 'Disallow the use of `cleanup`',
	recommended: {
		dom: false,
		angular: false,
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: false,
	},
	messages: {
		noManualCleanup: "`cleanup` is performed automatically by your test runner, you don't need manual cleanups.",
	},
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
