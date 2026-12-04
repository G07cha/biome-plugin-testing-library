import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-render-in-lifecycle.ts
export default defineTestingLibraryRule({
	name: 'no-render-in-lifecycle',
	biomeName: 'noRenderInLifecycle',
	pending: true,
	description: 'Disallow the use of `render` in testing frameworks setup functions',
	recommended: {
		dom: false,
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		noRenderInSetup: 'Forbidden usage of `render` within testing framework `{{ name }}` setup',
	},
	schema: [
		{
			type: 'object',
			properties: {
				allowTestingFrameworkSetupHook: {
					enum: ['beforeEach', 'beforeAll'],
					type: 'string',
				},
			},
			additionalProperties: false,
		},
	],
	defaultOptions: [
		{
			allowTestingFrameworkSetupHook: '',
		},
	],
	visit: [],
	create: () => undefined,
});
