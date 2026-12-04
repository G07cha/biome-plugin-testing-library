import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/prefer-screen-queries.ts
export default defineTestingLibraryRule({
	name: 'prefer-screen-queries',
	biomeName: 'preferScreenQueries',
	pending: true,
	description: 'Suggest using `screen` while querying',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		preferScreenQueries: 'Avoid destructuring queries from `render` result, use `screen.{{ name }}` instead',
	},
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
