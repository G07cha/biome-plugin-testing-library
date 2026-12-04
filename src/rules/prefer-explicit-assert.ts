import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/prefer-explicit-assert.ts
export default defineTestingLibraryRule({
	name: 'prefer-explicit-assert',
	biomeName: 'preferExplicitAssert',
	pending: true,
	description: 'Suggest using explicit assertions rather than standalone queries',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	messages: {
		preferExplicitAssert: 'Wrap stand-alone `{{queryType}}` query with `expect` function for better explicit assertion',
		preferExplicitAssertAssertion: '`getBy*` queries must be asserted with `{{assertion}}`',
	},
	schema: [
		{
			type: 'object',
			additionalProperties: false,
			properties: {
				assertion: {
					type: 'string',
					enum: ['toBeOnTheScreen', 'toBeInTheDocument', 'toBeTruthy', 'toBeDefined'],
				},
				includeFindQueries: {
					type: 'boolean',
				},
			},
		},
	],
	defaultOptions: [
		{
			includeFindQueries: true,
		},
	],
	visit: [],
	create: () => undefined,
});
