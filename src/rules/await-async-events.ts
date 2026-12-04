import {
	CALL,
	FUNCTION_LIKE,
	IDENT_EXPR,
	LITERAL_MEMBER_NAME,
	MEMBER,
	OBJECT_BINDING_PATTERN,
	OBJECT_BINDING_PROPERTY,
	OBJECT_BINDING_SHORTHAND,
	OBJECT_EXPR,
	PROPERTY_MEMBER,
	RETURN,
	SHORTHAND_PROPERTY_MEMBER,
	STATIC_MEMBER,
	VARIABLE_DECLARATOR,
} from '../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	callee,
	deepestIdentifier,
	esParent,
	exprOf,
	identName,
	isIdentifier,
	isNode,
	memberObject,
	type Node,
	staticMemberName,
	unwrapParens,
} from '../cst/nav';
import type { SemanticModel } from '../runtime/api';
import { defineTestingLibraryRule } from '../runtime/define';
import { bindingOf } from '../semantic/origin';
import {
	addAsyncToFunction,
	closestCallExpression,
	closestFunction,
	isPromiseHandled,
	promiseVariableReferences,
	resolveFunction,
	WrapperResolver,
} from '../testing-library/promises';

const FIRE_EVENT_NAME = 'fireEvent';
const USER_EVENT_NAME = 'userEvent';
const USER_EVENT_SETUP_FUNCTION_NAME = 'setup';
const MAX_DEPTH = 16;

type EventModule = 'fireEvent' | 'userEvent';

/** Upstream `isUserEventSetupCall`: `userEvent.setup()` (matched by name). */
function isUserEventSetupCall(node: Node | undefined): boolean {
	const n = unwrapParens(node);
	if (!n || !CALL.has(n)) return false;
	const c = callee(n);
	return (
		!!c &&
		STATIC_MEMBER.has(c) &&
		isIdentifier(memberObject(c), USER_EVENT_NAME) &&
		staticMemberName(c) === USER_EVENT_SETUP_FUNCTION_NAME
	);
}

/** Return statements belonging to `fn` itself (not to nested functions). */
function ownReturnStatements(fn: Node): Node[] {
	const out: Node[] = [];
	const visit = (node: Node) => {
		for (const child of node.children()) {
			if (!isNode(child) || FUNCTION_LIKE.has(child)) continue;
			if (RETURN.has(child)) out.push(child);
			visit(child);
		}
	};
	const body = (fn as AnyNode).body as Node | undefined;
	if (body) visit(body);
	return out;
}

/**
 * User-event instances resolved through bindings (upstream tracks the names of
 * variables assigned from `userEvent.setup()`, and of properties returned by
 * custom setup functions, in traversal order).
 */
class SetupInstances {
	constructor(private readonly model: SemanticModel) {}

	/** Whether the reference identifier `ref` is bound to a `userEvent.setup()` instance. */
	isInstance(ref: Node | undefined, depth = 0): boolean {
		if (ref?.kind !== 'JS_REFERENCE_IDENTIFIER' || depth > MAX_DEPTH) return false;
		const binding = bindingOf(this.model, ref);
		if (!binding) return false;
		const decl = binding.syntax() as Node;
		const parent = decl.parent;
		if (!parent) return false;
		// const user = userEvent.setup()
		if (VARIABLE_DECLARATOR.has(parent)) return isUserEventSetupCall((parent as AnyNode).initializer?.expression);
		// const { user, foo: alias } = customSetup()
		let key: string | undefined;
		if (OBJECT_BINDING_SHORTHAND.has(parent)) {
			if ((parent as AnyNode).init) return false;
			key = decl.text;
		} else if (OBJECT_BINDING_PROPERTY.has(parent)) {
			const member = (parent as AnyNode).member as Node | undefined;
			if ((parent as AnyNode).init || !member || !LITERAL_MEMBER_NAME.has(member)) return false;
			if (member.token('value')?.kind !== 'IDENT') return false;
			key = identName(member);
		} else {
			return false;
		}
		const pattern = parent.parent?.parent;
		const declarator = pattern?.parent;
		if (!pattern || !OBJECT_BINDING_PATTERN.has(pattern) || !declarator || !VARIABLE_DECLARATOR.has(declarator)) {
			return false;
		}
		const init = (declarator as AnyNode).initializer?.expression as Node | undefined;
		if (!init || !CALL.has(init)) return false;
		const setupCallee = (init as AnyNode).callee as Node | undefined;
		if (!setupCallee || !IDENT_EXPR.has(setupCallee)) return false;
		const fn = resolveFunction(this.model, setupCallee);
		return !!fn && this.setupProperties(fn, depth + 1).has(key);
	}

	/** Properties of the objects returned by `fn` that hold user-event instances. */
	private setupProperties(fn: Node, depth: number): Set<string> {
		const props = new Set<string>();
		for (const ret of ownReturnStatements(fn)) {
			const argument = (ret as AnyNode).argument as Node | undefined;
			const object = unwrapParens(argument);
			if (!object || !OBJECT_EXPR.has(object)) continue;
			for (const member of (object as AnyNode).members as readonly Node[]) {
				if (PROPERTY_MEMBER.has(member)) {
					const name = (member as AnyNode).name as Node | undefined;
					if (!name || !LITERAL_MEMBER_NAME.has(name) || name.token('value')?.kind !== 'IDENT') continue;
					const value = unwrapParens((member as AnyNode).value as Node | undefined);
					if (isUserEventSetupCall(value)) props.add(identName(name));
					else if (value && IDENT_EXPR.has(value) && this.isInstance((value as AnyNode).name, depth)) {
						props.add(identName(name));
					}
				} else if (SHORTHAND_PROPERTY_MEMBER.has(member)) {
					const ref = (member as AnyNode).name as Node | undefined;
					if (ref && this.isInstance(ref, depth)) props.add(ref.text);
				}
			}
		}
		return props;
	}
}

function hasCallAncestor(node: Node): boolean {
	return node.ancestors().some((a) => CALL.has(a));
}

/** The expression an identifier stands for: a reference's expression, or the member of a property name. */
function identifierExpression(identifier: Node): Node | undefined {
	if (identifier.kind === 'JS_REFERENCE_IDENTIFIER') {
		return IDENT_EXPR.has(identifier.parent) ? exprOf(identifier) : undefined;
	}
	const parent = identifier.parent;
	return parent && STATIC_MEMBER.has(parent) ? parent : undefined;
}

export default defineTestingLibraryRule({
	name: 'await-async-events',
	biomeName: 'awaitAsyncEvents',
	description: 'Enforce promises from async event methods are handled',
	notes: [
		'Wrapper functions and user-event instances (`const user = userEvent.setup()`, or destructured from a custom setup function) are resolved through semantic bindings rather than matched by name in traversal order: declarations after their use are recognised, and shadowed or unrelated bindings with the same name are not reported.',
	],
	recommended: {
		dom: [
			'error',
			{
				eventModule: 'userEvent',
			},
		],
		angular: [
			'error',
			{
				eventModule: 'userEvent',
			},
		],
		react: [
			'error',
			{
				eventModule: 'userEvent',
			},
		],
		vue: [
			'error',
			{
				eventModule: ['fireEvent', 'userEvent'],
			},
		],
		svelte: [
			'error',
			{
				eventModule: ['fireEvent', 'userEvent'],
			},
		],
		marko: [
			'error',
			{
				eventModule: ['fireEvent', 'userEvent'],
			},
		],
	},
	messages: {
		awaitAsyncEvent: 'Promise returned from async event method `{{ name }}` must be handled',
		awaitAsyncEventWrapper: 'Promise returned from `{{ name }}` wrapper over async event method must be handled',
	},
	fixable: true,
	schema: [
		{
			type: 'object',
			default: {},
			additionalProperties: false,
			properties: {
				eventModule: {
					default: 'userEvent',
					oneOf: [
						{
							enum: ['fireEvent', 'userEvent'],
							type: 'string',
						},
						{
							items: {
								type: 'string',
								enum: ['fireEvent', 'userEvent'],
							},
							type: 'array',
						},
					],
				},
			},
		},
	],
	defaultOptions: [
		{
			eventModule: 'userEvent',
		},
	],
	visit: ['JS_REFERENCE_IDENTIFIER', 'JS_NAME'],
	create({ detector, model, root, options, report }) {
		const { eventModule = USER_EVENT_NAME } = options[0] as { eventModule?: EventModule | EventModule[] };
		const eventModules = typeof eventModule === 'string' ? [eventModule] : eventModule;
		const isFireEventEnabled = eventModules.includes(FIRE_EVENT_NAME);
		const isUserEventEnabled = eventModules.includes(USER_EVENT_NAME);
		const instances = new SetupInstances(model);

		const setupVarsFor = (identifier: Node): Set<string> | undefined => {
			const parent = esParent(exprOf(identifier));
			if (!parent || !MEMBER.has(parent)) return undefined;
			const objectId = asIdentifier(memberObject(parent));
			return objectId && instances.isInstance(objectId) ? new Set([identName(objectId)]) : undefined;
		};

		const isEventMethod = (identifier: Node) =>
			(isFireEventEnabled && detector.isFireEventMethod(identifier)) ||
			(isUserEventEnabled && detector.isUserEventMethod(identifier, setupVarsFor(identifier)));

		const wrappers = new WrapperResolver(
			root,
			model,
			(_, identifier) =>
				identName(identifier) !== USER_EVENT_SETUP_FUNCTION_NAME &&
				isEventMethod(identifier) &&
				hasCallAncestor(identifier),
		);

		return (identifier) => {
			if (identifier.kind === 'JS_NAME' && !MEMBER.has(identifier.parent)) return;
			const name = identName(identifier);

			if (isEventMethod(identifier)) {
				if (name === USER_EVENT_SETUP_FUNCTION_NAME || !hasCallAncestor(identifier)) return;
				const closest = closestCallExpression(identifier);
				if (!closest || !esParent(closest)) return;
				const reportNode = callee(closest) ?? closest;
				const references = promiseVariableReferences(model, closest);

				if (references.length === 0) {
					if (isPromiseHandled(identifier)) return;
					report({
						node: reportNode,
						messageId: 'awaitAsyncEvent',
						data: { name },
						fix: (fixer) => {
							const member = esParent(exprOf(identifier));
							if (!member || !MEMBER.has(member)) return false;
							const fn = closestFunction(identifier);
							if (!fn) return false;
							const fnParent = esParent(fn);
							const calleeId = fnParent && deepestIdentifier(fnParent);
							if (calleeId && identName(calleeId) === 'forEach') return false;
							fixer.insertTextBefore(member, 'await ');
							return addAsyncToFunction(fixer, fn);
						},
					});
					return;
				}

				for (const reference of references) {
					if (isPromiseHandled(reference)) continue;
					report({ node: reportNode, messageId: 'awaitAsyncEvent', data: { name: identName(reference) } });
				}
				return;
			}

			if (!wrappers.hasWrappers) return;
			const expression = identifierExpression(identifier);
			if (!expression || !wrappers.isWrapper(expression) || !hasCallAncestor(identifier)) return;
			const closest = closestCallExpression(identifier);
			if (!closest || isPromiseHandled(identifier)) return;
			report({
				node: callee(closest) ?? closest,
				messageId: 'awaitAsyncEventWrapper',
				data: { name },
				fix: (fixer) => {
					const fn = closestFunction(identifier);
					if (!fn) return false;
					fixer.insertTextBefore(identifier.kind === 'JS_NAME' ? expression : identifier, 'await ');
					return addAsyncToFunction(fixer, fn);
				},
			});
		};
	},
});
