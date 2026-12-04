import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-unnecessary-act.ts
export default defineTestingLibraryRule({
	name: 'no-unnecessary-act',
	biomeName: 'noUnnecessaryAct',
	pending: true,
	description: 'Disallow wrapping Testing Library utils or empty callbacks in `act`',
	recommended: {
		dom: false,
		angular: false,
		react: 'error',
		vue: false,
		svelte: false,
		marko: 'error',
	},
	messages: {
		noUnnecessaryActTestingLibraryUtil: 'Avoid wrapping Testing Library util calls in `act`',
		noUnnecessaryActEmptyFunction: 'Avoid wrapping empty function in `act`',
	},
	schema: [
		{
			type: 'object',
			properties: {
				isStrict: {
					type: 'boolean',
				},
			},
			additionalProperties: false,
		},
	],
	defaultOptions: [
		{
			isStrict: true,
		},
	],
	visit: [],
	create: () => undefined,
});
