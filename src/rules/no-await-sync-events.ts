import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-await-sync-events.ts
export default defineTestingLibraryRule({
	name: 'no-await-sync-events',
	biomeName: 'noAwaitSyncEvents',
	pending: true,
	description: 'Disallow unnecessary `await` for sync events',
	recommended: {
		dom: [
			'error',
			{
				eventModules: ['fire-event'],
			},
		],
		angular: [
			'error',
			{
				eventModules: ['fire-event'],
			},
		],
		react: [
			'error',
			{
				eventModules: ['fire-event'],
			},
		],
		vue: false,
		svelte: false,
		marko: false,
	},
	messages: {
		noAwaitSyncEvents: '`{{ name }}` is sync and does not need `await` operator',
	},
	schema: [
		{
			type: 'object',
			properties: {
				eventModules: {
					type: 'array',
					items: {
						type: 'string',
						enum: ['fire-event', 'user-event'],
					},
					minItems: 1,
					default: ['fire-event'],
				},
			},
			additionalProperties: false,
		},
	],
	defaultOptions: [
		{
			eventModules: ['fire-event'],
		},
	],
	visit: [],
	create: () => undefined,
});
