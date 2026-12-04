import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-global-regexp-flag-in-query.ts
export default defineTestingLibraryRule({
	name: 'no-global-regexp-flag-in-query',
	biomeName: 'noGlobalRegexpFlagInQuery',
	pending: true,
	description: 'Disallow the use of the global RegExp flag (/g) in queries',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		noGlobalRegExpFlagInQuery: 'Avoid using the global RegExp flag (/g) in queries',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
