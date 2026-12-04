import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-node-access.ts
export default defineTestingLibraryRule({
	name: 'no-node-access',
	biomeName: 'noNodeAccess',
	pending: true,
	description: 'Disallow direct Node access',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		noNodeAccess: 'Avoid direct Node access. Prefer using the methods from Testing Library.',
	},
	schema: [
		{
			type: 'object',
			properties: {
				allowContainerFirstChild: {
					type: 'boolean',
				},
			},
			additionalProperties: false,
		},
	],
	defaultOptions: [
		{
			allowContainerFirstChild: false,
		},
	],
	visit: [],
	create: () => undefined,
});
