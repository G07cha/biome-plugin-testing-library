import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/prefer-query-by-disappearance.ts
export default defineTestingLibraryRule({
	name: 'prefer-query-by-disappearance',
	biomeName: 'preferQueryByDisappearance',
	pending: true,
	description: 'Suggest using `queryBy*` queries when waiting for disappearance',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		preferQueryByDisappearance: 'Prefer using queryBy* when waiting for disappearance',
	},
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
