import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/consistent-data-testid.ts
export default defineTestingLibraryRule({
	name: 'consistent-data-testid',
	biomeName: 'consistentDataTestid',
	pending: true,
	description: 'Ensures consistent usage of `data-testid`',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	messages: {
		consistentDataTestId: '`{{attr}}` "{{value}}" should match `{{regex}}`',
		consistentDataTestIdCustomMessage: '`{{message}}`',
	},
	schema: [
		{
			type: 'object',
			default: {},
			additionalProperties: false,
			required: ['testIdPattern'],
			properties: {
				testIdPattern: {
					type: 'string',
				},
				testIdAttribute: {
					default: 'data-testid',
					oneOf: [
						{
							type: 'string',
						},
						{
							type: 'array',
							items: {
								type: 'string',
							},
						},
					],
				},
				customMessage: {
					type: 'string',
				},
			},
		},
	],
	defaultOptions: [
		{
			testIdPattern: '',
			testIdAttribute: 'data-testid',
		},
	],
	skipRuleReportingCheck: true,
	visit: [],
	create: () => undefined,
});
