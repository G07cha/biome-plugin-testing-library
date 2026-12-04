import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-wait-for-side-effects.ts
export default defineTestingLibraryRule({
	name: 'no-wait-for-side-effects',
	biomeName: 'noWaitForSideEffects',
	pending: true,
	description: 'Disallow the use of side effects in `waitFor`',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		noSideEffectsWaitFor: 'Avoid using side effects within `waitFor` callback',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
