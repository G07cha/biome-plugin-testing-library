import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/prefer-presence-queries.ts
export default defineTestingLibraryRule({
	name: 'prefer-presence-queries',
	biomeName: 'preferPresenceQueries',
	pending: true,
	description: 'Ensure appropriate `get*`/`query*` queries are used with their respective matchers',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		wrongPresenceQuery: 'Use `getBy*` queries rather than `queryBy*` for checking element is present',
		wrongAbsenceQuery: 'Use `queryBy*` queries rather than `getBy*` for checking element is NOT present',
	},
	fixable: true,
	schema: [
		{
			type: 'object',
			additionalProperties: false,
			properties: {
				presence: {
					type: 'boolean',
				},
				absence: {
					type: 'boolean',
				},
			},
		},
	],
	defaultOptions: [
		{
			presence: true,
			absence: true,
		},
	],
	visit: [],
	create: () => undefined,
});
