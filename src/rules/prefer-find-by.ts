import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/prefer-find-by.ts
export default defineTestingLibraryRule({
	name: 'prefer-find-by',
	biomeName: 'preferFindBy',
	pending: true,
	description: 'Suggest using `find(All)By*` query instead of `waitFor` + `get(All)By*` to wait for elements',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		preferFindBy: 'Prefer `{{queryVariant}}{{queryMethod}}` query over using `waitFor` + `{{prevQuery}}`',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
