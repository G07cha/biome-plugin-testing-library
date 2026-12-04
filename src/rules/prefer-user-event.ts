import { CALL, IDENT_EXPR, MEMBER, STATIC_MEMBER, STRING_LITERAL_EXPR, VARIABLE_DECLARATOR } from '../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	callArgs,
	callee,
	esParent,
	exprOf,
	identName,
	memberProperty,
	type Node,
	unquote,
	unwrapParens,
} from '../cst/nav';
import { nodeKinds } from '../runtime/api';
import { defineTestingLibraryRule } from '../runtime/define';
import { bindingOf } from '../semantic/origin';

type UserEventMethod =
	| 'click'
	| 'dblClick'
	| 'type'
	| 'upload'
	| 'clear'
	| 'selectOptions'
	| 'deselectOptions'
	| 'tab'
	| 'hover'
	| 'unhover'
	| 'paste';

// Maps fireEvent methods to userEvent. Those not found here have no equivalent (yet).
const MAPPING_TO_USER_EVENT: Record<string, readonly UserEventMethod[]> = {
	click: ['click', 'type', 'selectOptions', 'deselectOptions'],
	change: ['upload', 'type', 'clear', 'selectOptions', 'deselectOptions'],
	dblClick: ['dblClick'],
	input: ['type', 'upload', 'selectOptions', 'deselectOptions', 'paste'],
	keyDown: ['type', 'tab'],
	keyPress: ['type'],
	keyUp: ['type', 'tab'],
	mouseDown: ['click', 'dblClick', 'selectOptions', 'deselectOptions'],
	mouseEnter: ['hover', 'selectOptions', 'deselectOptions'],
	mouseLeave: ['unhover'],
	mouseMove: ['hover', 'unhover', 'selectOptions', 'deselectOptions'],
	mouseOut: ['unhover'],
	mouseOver: ['hover', 'selectOptions', 'deselectOptions'],
	mouseUp: ['click', 'dblClick', 'selectOptions', 'deselectOptions'],
	paste: ['paste'],
	pointerDown: ['click', 'dblClick', 'selectOptions', 'deselectOptions'],
	pointerEnter: ['hover', 'selectOptions', 'deselectOptions'],
	pointerLeave: ['unhover'],
	pointerMove: ['hover', 'unhover', 'selectOptions', 'deselectOptions'],
	pointerOut: ['unhover'],
	pointerOver: ['hover', 'selectOptions', 'deselectOptions'],
	pointerUp: ['click', 'dblClick', 'selectOptions', 'deselectOptions'],
};

const FIRE_EVENT_MAPPED_METHODS = Object.keys(MAPPING_TO_USER_EVENT);

function buildErrorMessage(fireEventMethod: string): string {
	const mapped = Object.hasOwn(MAPPING_TO_USER_EVENT, fireEventMethod)
		? MAPPING_TO_USER_EVENT[fireEventMethod]
		: undefined;
	const methods = mapped?.map((m) => `userEvent.${m}`) ?? [];
	return methods.join(', ').replace(/, ([a-zA-Z.]+)$/, ', or $1');
}

/**
 * ESTree node types upstream's `findClosestCallExpressionNode(node, true)` may
 * climb through (`ValidLeftHandSideExpressions`), as CST kinds.
 */
const CLIMBABLE = MEMBER.union(
	nodeKinds(
		'JS_CLASS_EXPRESSION',
		'JS_CLASS_DECLARATION',
		'JS_FUNCTION_EXPRESSION',
		'JS_STRING_LITERAL_EXPRESSION',
		'JS_NUMBER_LITERAL_EXPRESSION',
		'JS_BOOLEAN_LITERAL_EXPRESSION',
		'JS_NULL_LITERAL_EXPRESSION',
		'JS_REGEX_LITERAL_EXPRESSION',
		'JS_BIGINT_LITERAL_EXPRESSION',
		'JS_TEMPLATE_EXPRESSION',
		'JS_ARRAY_EXPRESSION',
		'JS_ARRAY_BINDING_PATTERN',
		'JSX_TAG_EXPRESSION',
		'JSX_ELEMENT',
		'JSX_SELF_CLOSING_ELEMENT',
		'JSX_FRAGMENT',
		'JSX_OPENING_ELEMENT',
	),
);

/** Upstream `findClosestCallExpressionNode(identifier, true)`. */
function closestCall(identifier: Node): Node | undefined {
	let current: Node | undefined = esParent(exprOf(identifier));
	for (let depth = 0; current && depth < 64; depth++) {
		if (CALL.has(current)) return current;
		if (!CLIMBABLE.has(current)) return undefined;
		current = esParent(current);
	}
	return undefined;
}

/** Value of an ESTree string `Literal` (template literals have no `value`). */
function stringLiteralValue(node: Node | undefined): string | undefined {
	if (!node || !STRING_LITERAL_EXPR.has(node)) return undefined;
	const tok = node.token('valueToken');
	return tok ? unquote(tok.text) : undefined;
}

export default defineTestingLibraryRule({
	name: 'prefer-user-event',
	biomeName: 'preferUserEvent',
	description: 'Suggest using `userEvent` over `fireEvent` for simulating user interactions',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	notes: [
		'A variable passed as the event to `fireEvent(element, event)` is resolved through its binding to its `createEvent(…)` initializer, so declarations after the call (hoisting) and shadowed names are handled by scope rather than by name.',
	],
	messages: {
		preferUserEvent: 'Prefer using {{userEventMethods}} over fireEvent.{{fireEventMethod}}',
	},
	schema: [
		{
			type: 'object',
			properties: {
				allowedMethods: {
					type: 'array',
				},
			},
			additionalProperties: false,
		},
	],
	defaultOptions: [
		{
			allowedMethods: [] as unknown[],
		},
	],
	visit: ['JS_REFERENCE_IDENTIFIER', 'JS_NAME'],
	create: ({ options, detector, model, report }) => {
		const allowedMethods = (options[0]?.allowedMethods ?? []) as unknown[];
		const isAllowed = (methodName: string) =>
			!FIRE_EVENT_MAPPED_METHODS.includes(methodName) || allowedMethods.includes(methodName);

		/** Event name of a `createEvent(…)` call (upstream VariableDeclarator handler / inline handling). */
		const createEventName = (call: Node): string | undefined => {
			const c = callee(call);
			if (c && STATIC_MEMBER.has(c)) {
				const prop = memberProperty(c);
				return prop ? identName(prop) : undefined;
			}
			if (c && MEMBER.has(c)) {
				const prop = asIdentifier(memberProperty(c));
				return prop ? identName(prop) : undefined;
			}
			return stringLiteralValue(callArgs(call)[0]);
		};

		/** A `const evt = createEvent…(…)` variable passed as the event: its event name if not allowed. */
		const createEventVariable = (ident: Node): string | undefined => {
			const binding = bindingOf(model, ident);
			if (!binding) return undefined;
			const declarator = binding.syntax().parent;
			if (!declarator || !VARIABLE_DECLARATOR.has(declarator)) return undefined;
			const init = unwrapParens((declarator as AnyNode).initializer?.expression as Node | undefined);
			if (!init || !CALL.has(init) || !detector.isCreateEventUtil(init)) return undefined;
			const name = createEventName(init) ?? '';
			return isAllowed(name) ? undefined : name;
		};

		const fireEventMethodName = (call: Node, node: Node): string | undefined => {
			const c = callee(call);
			if (!c || (!IDENT_EXPR.has(c) && !MEMBER.has(c))) return identName(node);
			const second = callArgs(call)[1];
			const secondId = asIdentifier(second);
			if (secondId) {
				const name = createEventVariable(secondId);
				if (name !== undefined) return name;
			}
			if (!second || !CALL.has(second) || !detector.isCreateEventUtil(second)) return identName(node);
			const secondCallee = callee(second);
			if (secondCallee && IDENT_EXPR.has(secondCallee)) {
				// createEvent('click', foo)
				return stringLiteralValue(callArgs(second)[0]);
			}
			// createEvent.click(foo)
			if (secondCallee && STATIC_MEMBER.has(secondCallee)) {
				const prop = memberProperty(secondCallee);
				return prop ? identName(prop) : undefined;
			}
			const prop = secondCallee && MEMBER.has(secondCallee) ? asIdentifier(memberProperty(secondCallee)) : undefined;
			return prop ? identName(prop) : undefined;
		};

		return (node) => {
			if (!detector.isFireEventMethod(node)) return;
			const call = closestCall(node);
			if (!call) return;
			const methodName = fireEventMethodName(call, node);
			if (!methodName || isAllowed(methodName)) return;
			const reportNode = callee(call);
			if (!reportNode) return;
			report({
				node: reportNode,
				messageId: 'preferUserEvent',
				data: {
					userEventMethods: buildErrorMessage(methodName),
					fireEventMethod: methodName,
				},
			});
		};
	},
});
