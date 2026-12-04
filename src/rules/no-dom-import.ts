import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-dom-import.ts
export default defineTestingLibraryRule({
	name: 'no-dom-import',
	biomeName: 'noDomImport',
	pending: true,
	description: 'Disallow importing from DOM Testing Library',
	recommended: {
		dom: false,
		angular: ['error', 'angular'],
		react: ['error', 'react'],
		vue: ['error', 'vue'],
		svelte: ['error', 'svelte'],
		marko: ['error', 'marko'],
	},
	messages: {
		noDomImport:
			'import from DOM Testing Library is restricted, import from corresponding Testing Library framework instead',
		noDomImportFramework: 'import from DOM Testing Library is restricted, import from {{module}} instead',
	},
	fixable: true,
	schema: [
		{
			type: 'string',
		},
	],
	defaultOptions: [''],
	visit: [],
	create: () => undefined,
});
