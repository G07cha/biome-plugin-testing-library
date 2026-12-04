import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/await-async-queries.ts
export default defineTestingLibraryRule({
	name: 'await-async-queries',
	biomeName: 'awaitAsyncQueries',
	pending: true,
	description: 'Enforce promises from async queries to be handled',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		awaitAsyncQuery: 'promise returned from `{{ name }}` query must be handled',
		asyncQueryWrapper: 'promise returned from `{{ name }}` wrapper over async query must be handled',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
