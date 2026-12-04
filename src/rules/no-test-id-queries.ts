import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-test-id-queries.ts
export default defineTestingLibraryRule({
	name: 'no-test-id-queries',
	biomeName: 'noTestIdQueries',
	pending: true,
	description: 'Ensure no `data-testid` queries are used',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	messages: {
		noTestIdQueries: 'Using `data-testid` queries is not recommended. Use a more descriptive query instead.',
	},
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
