import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/prefer-user-event.ts
export default defineTestingLibraryRule({
	name: 'prefer-user-event',
	biomeName: 'preferUserEvent',
	pending: true,
	description: 'Suggest using `userEvent` over `fireEvent` for simulating user interactions',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	messages: {
		preferUserEvent: 'Prefer using {{userEventMethods}} over fireEvent.{{fireEventMethod}}',
	},
	schema: [
		{
			type: 'object',
			properties: {
				allowedMethods: {
					type: 'array',
				},
			},
			additionalProperties: false,
		},
	],
	defaultOptions: [
		{
			allowedMethods: [],
		},
	],
	visit: [],
	create: () => undefined,
});
