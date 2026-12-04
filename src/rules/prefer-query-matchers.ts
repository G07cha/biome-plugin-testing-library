import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/prefer-query-matchers.ts
export default defineTestingLibraryRule({
	name: 'prefer-query-matchers',
	biomeName: 'preferQueryMatchers',
	pending: true,
	description: 'Ensure the configured `get*`/`query*` query is used with the corresponding matchers',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	messages: {
		wrongQueryForMatcher: 'Use `{{ query }}By*` queries for {{ matcher }}',
	},
	schema: [
		{
			type: 'object',
			additionalProperties: false,
			properties: {
				validEntries: {
					type: 'array',
					items: {
						type: 'object',
						properties: {
							query: {
								type: 'string',
								enum: ['get', 'query'],
							},
							matcher: {
								type: 'string',
							},
						},
						additionalProperties: false,
					},
				},
			},
		},
	],
	defaultOptions: [
		{
			validEntries: [],
		},
	],
	visit: [],
	create: () => undefined,
});
