import { AWAIT, CALL, NEW, VARIABLE_DECLARATOR } from '../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	callArgs,
	deepestIdentifier,
	esParent,
	exprOf,
	identName,
	isIdentifier,
	type Node,
	unwrapParens,
} from '../cst/nav';
import { nodeKinds } from '../runtime/api';
import { defineTestingLibraryRule, type RuleContext } from '../runtime/define';
import { bindingOf } from '../semantic/origin';

/**
 * Upstream `ValidLeftHandSideExpressions`: ESTree parents that
 * `findClosestCallExpressionNode(node, true)` may climb through.
 */
const VALID_LHS_PARENT = nodeKinds(
	'JS_CALL_EXPRESSION',
	'JS_CLASS_EXPRESSION',
	'JS_CLASS_DECLARATION',
	'JS_FUNCTION_EXPRESSION',
	'JS_TEMPLATE_EXPRESSION',
	'JS_TEMPLATE_ELEMENT',
	'JS_STATIC_MEMBER_EXPRESSION',
	'JS_COMPUTED_MEMBER_EXPRESSION',
	'JS_ARRAY_EXPRESSION',
	'JS_ARRAY_BINDING_PATTERN',
	'JS_ARRAY_ASSIGNMENT_PATTERN',
	'JSX_ELEMENT',
	'JSX_SELF_CLOSING_ELEMENT',
	'JSX_FRAGMENT',
	'JSX_OPENING_ELEMENT',
	'JS_NEW_TARGET_EXPRESSION',
	'JS_IMPORT_META_EXPRESSION',
	'JS_OBJECT_EXPRESSION',
	'JS_OBJECT_BINDING_PATTERN',
	'JS_OBJECT_ASSIGNMENT_PATTERN',
	'JS_SUPER_EXPRESSION',
	'JS_THIS_EXPRESSION',
	'TS_NON_NULL_ASSERTION_EXPRESSION',
	'TS_AS_EXPRESSION',
	'JS_ARROW_FUNCTION_EXPRESSION',
);

/** Upstream `findClosestCallExpressionNode(node, true)`. */
function closestCallRestricted(node: Node): Node | undefined {
	let current: Node | undefined = exprOf(node);
	while (current) {
		if (CALL.has(current)) return current;
		const parent = esParent(current);
		if (!parent || !VALID_LHS_PARENT.has(parent)) return undefined;
		current = parent;
	}
	return undefined;
}

/**
 * The declarator declaring a binding (ESTree `def.node` for variable
 * definitions), climbing through destructuring patterns.
 */
function declaratorOfBindingSyntax(decl: Node): Node | undefined {
	let current = decl.parent;
	while (current) {
		if (VARIABLE_DECLARATOR.has(current)) return current;
		if (!current.kind.includes('BINDING_PATTERN')) return undefined;
		current = current.parent;
	}
	return undefined;
}

const MAX_DEPTH = 64;

function isPromiseIdentifier(node: Node | undefined): boolean {
	return isIdentifier(node, 'Promise');
}

export default defineTestingLibraryRule({
	name: 'no-promise-in-fire-event',
	biomeName: 'noPromiseInFireEvent',
	description: 'Disallow the use of promises passed to a `fireEvent` method',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		noPromiseInFireEvent: "A promise shouldn't be passed to a `fireEvent` method, instead pass the DOM element",
	},
	schema: [],
	defaultOptions: [],
	visit: ['JS_REFERENCE_IDENTIFIER', 'JS_NAME'],
	triggers: () => ['fireEvent'],
	create(context: RuleContext<readonly []>) {
		const { detector, model } = context;

		const checkSuspiciousNode = (input: Node | undefined, originalNode: Node | undefined, depth: number): void => {
			const node = unwrapParens(input);
			if (!node || AWAIT.has(node)) return;

			if (NEW.has(node)) {
				if (isPromiseIdentifier(unwrapParens((node as AnyNode).callee))) {
					context.report({ node: originalNode ?? node, messageId: 'noPromiseInFireEvent' });
					return;
				}
			}

			if (CALL.has(node)) {
				const id = deepestIdentifier(node);
				if (!id) return;
				if (detector.isAsyncQuery(id) || identName(id) === 'Promise') {
					context.report({ node: originalNode ?? node, messageId: 'noPromiseInFireEvent' });
					return;
				}
			}

			const ident = asIdentifier(node);
			if (ident && ident.kind === 'JS_REFERENCE_IDENTIFIER') {
				const binding = bindingOf(model, ident);
				if (!binding) return;
				const declarator = declaratorOfBindingSyntax(binding.syntax() as Node);
				const init = (declarator as AnyNode)?.initializer?.expression as Node | undefined;
				// depth guard: cyclic initializers (`var a = b, b = a`) would recurse forever
				if (!init || depth > MAX_DEPTH) return;
				checkSuspiciousNode(init, ident, depth + 1);
			}
		};

		return (node) => {
			if (!detector.isFireEventMethod(node)) return;
			const call = closestCallRestricted(node);
			if (!call) return;
			const [first] = callArgs(call);
			if (!first) return;
			checkSuspiciousNode(first, undefined, 0);
		};
	},
});
