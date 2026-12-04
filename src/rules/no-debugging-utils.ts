import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-debugging-utils.ts
export default defineTestingLibraryRule({
	name: 'no-debugging-utils',
	biomeName: 'noDebuggingUtils',
	pending: true,
	description: 'Disallow the use of debugging utilities like `debug`',
	recommended: {
		dom: false,
		angular: 'warn',
		react: 'warn',
		vue: 'warn',
		svelte: 'warn',
		marko: 'warn',
	},
	messages: {
		noDebug: 'Unexpected debug statement',
	},
	schema: [
		{
			type: 'object',
			properties: {
				utilsToCheckFor: {
					type: 'object',
					properties: {
						prettyFormat: {
							type: 'boolean',
						},
						logDOM: {
							type: 'boolean',
						},
						logRoles: {
							type: 'boolean',
						},
						prettyDOM: {
							type: 'boolean',
						},
						logTestingPlaygroundURL: {
							type: 'boolean',
						},
						debug: {
							type: 'boolean',
						},
					},
					additionalProperties: false,
				},
			},
			additionalProperties: false,
		},
	],
	defaultOptions: [
		{
			utilsToCheckFor: {
				debug: true,
				logTestingPlaygroundURL: true,
				prettyDOM: true,
				logRoles: true,
				logDOM: true,
				prettyFormat: true,
			},
		},
	],
	visit: [],
	create: () => undefined,
});
