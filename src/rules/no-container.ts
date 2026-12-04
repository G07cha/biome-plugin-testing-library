import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-container.ts
export default defineTestingLibraryRule({
	name: 'no-container',
	biomeName: 'noContainer',
	pending: true,
	description: 'Disallow the use of `container` methods',
	recommended: {
		dom: false,
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		noContainer: 'Avoid using container methods. Prefer using the methods from Testing Library, such as "getByRole()"',
	},
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
