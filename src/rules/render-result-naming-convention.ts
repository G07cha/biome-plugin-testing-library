import { BINDING_IDENT } from '../cst/kinds';
import type { AnyNode, Node } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import { isRenderResultDeclarator } from '../testing-library/render';
import { renderTriggers } from '../testing-library/triggers';

const ALLOWED_VAR_NAMES = ['view', 'utils'];

export default defineTestingLibraryRule({
	name: 'render-result-naming-convention',
	biomeName: 'renderResultNamingConvention',
	description: 'Enforce a valid naming for return value from `render`',
	recommended: {
		dom: false,
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	notes: [
		"Render wrappers are resolved through the callee's binding (function declaration or `const f = () => \u2026`) instead of upstream's traversal-order name list: wrappers declared after their use (hoisted) are detected, and shadowed or unrelated functions with a wrapper's name are not.",
	],
	messages: {
		renderResultNamingConvention:
			'`{{ renderResultName }}` is not a recommended name for `render` returned value. Instead, you should destructure it, or name it using one of: `view`, or `utils`',
	},
	schema: [],
	defaultOptions: [],
	visit: ['JS_VARIABLE_DECLARATOR'],
	triggers: ({ settings }) => renderTriggers(settings),
	create:
		({ detector, report }) =>
		(declarator) => {
			const id = (declarator as AnyNode).id as Node | undefined;
			// destructuring (object or array pattern) is fine
			if (!id || !BINDING_IDENT.has(id)) return;
			const renderResultName = id.text;
			if (ALLOWED_VAR_NAMES.includes(renderResultName)) return;
			if (!isRenderResultDeclarator(detector, declarator)) return;
			report({ node: declarator, messageId: 'renderResultNamingConvention', data: { renderResultName } });
		},
});
