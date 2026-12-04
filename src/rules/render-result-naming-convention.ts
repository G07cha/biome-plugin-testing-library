import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/render-result-naming-convention.ts
export default defineTestingLibraryRule({
	name: 'render-result-naming-convention',
	biomeName: 'renderResultNamingConvention',
	pending: true,
	description: 'Enforce a valid naming for return value from `render`',
	recommended: {
		dom: false,
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		renderResultNamingConvention:
			'`{{ renderResultName }}` is not a recommended name for `render` returned value. Instead, you should destructure it, or name it using one of: `view`, or `utils`',
	},
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
