import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/prefer-implicit-assert.ts
export default defineTestingLibraryRule({
	name: 'prefer-implicit-assert',
	biomeName: 'preferImplicitAssert',
	pending: true,
	description: 'Suggest using implicit assertions for getBy* & findBy* queries',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	messages: {
		preferImplicitAssert:
			"Don't wrap `{{queryType}}` query with `expect` & presence matchers like `toBeInTheDocument` or `not.toBeNull` as `{{queryType}}` queries fail implicitly when element is not found",
	},
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
