import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/await-async-utils.ts
export default defineTestingLibraryRule({
	name: 'await-async-utils',
	biomeName: 'awaitAsyncUtils',
	pending: true,
	description: 'Enforce promises from async utils to be awaited properly',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		awaitAsyncUtil: 'Promise returned from `{{ name }}` must be handled',
		asyncUtilWrapper: 'Promise returned from {{ name }} wrapper over async util must be handled',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
