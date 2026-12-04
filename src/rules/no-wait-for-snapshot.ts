import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-wait-for-snapshot.ts
export default defineTestingLibraryRule({
	name: 'no-wait-for-snapshot',
	biomeName: 'noWaitForSnapshot',
	pending: true,
	description: 'Ensures no snapshot is generated inside of a `waitFor` call',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		noWaitForSnapshot: "A snapshot can't be generated inside of a `{{ name }}` call",
	},
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
