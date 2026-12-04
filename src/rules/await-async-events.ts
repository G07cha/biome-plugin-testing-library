import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/await-async-events.ts
export default defineTestingLibraryRule({
	name: 'await-async-events',
	biomeName: 'awaitAsyncEvents',
	pending: true,
	description: 'Enforce promises from async event methods are handled',
	recommended: {
		dom: [
			'error',
			{
				eventModule: 'userEvent',
			},
		],
		angular: [
			'error',
			{
				eventModule: 'userEvent',
			},
		],
		react: [
			'error',
			{
				eventModule: 'userEvent',
			},
		],
		vue: [
			'error',
			{
				eventModule: ['fireEvent', 'userEvent'],
			},
		],
		svelte: [
			'error',
			{
				eventModule: ['fireEvent', 'userEvent'],
			},
		],
		marko: [
			'error',
			{
				eventModule: ['fireEvent', 'userEvent'],
			},
		],
	},
	messages: {
		awaitAsyncEvent: 'Promise returned from async event method `{{ name }}` must be handled',
		awaitAsyncEventWrapper: 'Promise returned from `{{ name }}` wrapper over async event method must be handled',
	},
	fixable: true,
	schema: [
		{
			type: 'object',
			default: {},
			additionalProperties: false,
			properties: {
				eventModule: {
					default: 'userEvent',
					oneOf: [
						{
							enum: ['fireEvent', 'userEvent'],
							type: 'string',
						},
						{
							items: {
								type: 'string',
								enum: ['fireEvent', 'userEvent'],
							},
							type: 'array',
						},
					],
				},
			},
		},
	],
	defaultOptions: [
		{
			eventModule: 'userEvent',
		},
	],
	visit: [],
	create: () => undefined,
});
