import { CALL, MEMBER } from '../cst/kinds';
import { asIdentifier, callee, identName, memberProperty, type Node } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import type { Detector } from '../testing-library/detector';

const SNAPSHOT_REGEXP = /^(toMatchSnapshot|toMatchInlineSnapshot)$/;

/** Async util identifier called by `call` (`waitFor(…)` / `x.waitFor(…)`), if any. */
function asyncUtilCallee(call: Node, detector: Detector): Node | undefined {
	const c = callee(call) as Node;
	// the callee itself, or an ESTree `Identifier` member property (a private name is not one)
	const id = asIdentifier(MEMBER.has(c) ? memberProperty(c) : c);
	return id && detector.isAsyncUtil(id) ? id : undefined;
}

export default defineTestingLibraryRule({
	name: 'no-wait-for-snapshot',
	biomeName: 'noWaitForSnapshot',
	description: 'Ensures no snapshot is generated inside of a `waitFor` call',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		noWaitForSnapshot: "A snapshot can't be generated inside of a `{{ name }}` call",
	},
	schema: [],
	defaultOptions: [],
	// Kinds that ESTree models as `Identifier` (JSX identifiers are `JSXIdentifier` there).
	visit: [
		'JS_REFERENCE_IDENTIFIER',
		'JS_NAME',
		'JS_IDENTIFIER_BINDING',
		'JS_IDENTIFIER_ASSIGNMENT',
		'JS_LITERAL_MEMBER_NAME',
	],
	triggers: () => ['Snapshot'],
	create:
		({ detector, report }) =>
		(node) => {
			if (node.kind === 'JS_LITERAL_MEMBER_NAME' && node.token('value')?.kind !== 'IDENT') return;
			const name = identName(node);
			if (!SNAPSHOT_REGEXP.test(name)) return;
			for (const ancestor of node.ancestors()) {
				if (!CALL.has(ancestor)) continue;
				const util = asyncUtilCallee(ancestor, detector);
				if (util) {
					report({ node, messageId: 'noWaitForSnapshot', data: { name: identName(util) } });
					return;
				}
			}
		},
});
