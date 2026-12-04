import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-wait-for-multiple-assertions.ts
export default defineTestingLibraryRule({
	name: 'no-wait-for-multiple-assertions',
	biomeName: 'noWaitForMultipleAssertions',
	pending: true,
	description: 'Disallow the use of multiple `expect` calls inside `waitFor`',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		noWaitForMultipleAssertion: 'Avoid using multiple assertions within `waitFor` callback',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
