import {
	ARROW,
	AWAIT,
	BINDING_IDENT,
	CALL,
	COMPUTED_MEMBER,
	CONDITIONAL,
	FUNCTION,
	FUNCTION_DECL,
	FUNCTION_EXPR,
	FUNCTION_LIKE,
	IDENT_EXPR,
	LITERAL_MEMBER_NAME,
	LOGICAL,
	MEMBER,
	OBJECT_BINDING_PATTERN,
	OBJECT_BINDING_PROPERTY,
	OBJECT_BINDING_SHORTHAND,
	OBJECT_EXPR,
	PROPERTY_MEMBER,
	SEQUENCE,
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
	firstToken,
	functionReturnedExpression,
	identName,
	isAsyncFunction,
	isIdentifier,
	memberObject,
	memberProperty,
	memberPropertyName,
	type Node,
	sameNode,
	textRange,
	unwrapExpression,
	unwrapParens,
} from '../cst/nav';
import type { Fixer } from '../fix/fixer';
import type { SemanticModel } from '../runtime/api';
import { nodeKinds } from '../runtime/api';
import { bindingOf } from '../semantic/origin';

// Promise handling shared by `await-async-queries`, `await-async-utils` and
// `await-async-events` (upstream `isPromiseHandled`, `getVariableReferences`,
// `findClosestCallExpressionNode`, `getInnermostReturningFunction` and the
// `addAsyncToFunctionFix` helper), built on CST ancestors and semantic bindings.

/**
 * CST kinds of the ESTree parents upstream `findClosestCallExpressionNode`
 * climbs through when restricted to the inner scope (`ValidLeftHandSideExpressions`).
 */
const VALID_LEFT_HAND_SIDE = nodeKinds(
	'JS_CALL_EXPRESSION',
	'JS_CLASS_EXPRESSION',
	'JS_CLASS_DECLARATION',
	'JS_CLASS_EXPORT_DEFAULT_DECLARATION',
	'JS_FUNCTION_EXPRESSION',
	'JS_STRING_LITERAL_EXPRESSION',
	'JS_NUMBER_LITERAL_EXPRESSION',
	'JS_BIGINT_LITERAL_EXPRESSION',
	'JS_BOOLEAN_LITERAL_EXPRESSION',
	'JS_NULL_LITERAL_EXPRESSION',
	'JS_REGEX_LITERAL_EXPRESSION',
	'JS_TEMPLATE_EXPRESSION',
	'JS_TEMPLATE_ELEMENT',
	'JS_STATIC_MEMBER_EXPRESSION',
	'JS_COMPUTED_MEMBER_EXPRESSION',
	'JS_ARRAY_EXPRESSION',
	'JS_ARRAY_BINDING_PATTERN',
	'JS_ARRAY_ASSIGNMENT_PATTERN',
	'JSX_ELEMENT',
	'JSX_FRAGMENT',
	'JSX_OPENING_ELEMENT',
	'JSX_SELF_CLOSING_ELEMENT',
	'JS_IMPORT_META_EXPRESSION',
	'JS_NEW_TARGET_EXPRESSION',
	'JS_OBJECT_EXPRESSION',
	'JS_OBJECT_BINDING_PATTERN',
	'JS_OBJECT_ASSIGNMENT_PATTERN',
	'JS_SUPER_EXPRESSION',
	'JS_THIS_EXPRESSION',
	'TS_NON_NULL_ASSERTION_EXPRESSION',
	'TS_AS_EXPRESSION',
	'JS_ARROW_FUNCTION_EXPRESSION',
);

const ARRAY_EXPR = nodeKinds('JS_ARRAY_EXPRESSION');
const RETURN_STMT = nodeKinds('JS_RETURN_STATEMENT');
const METHOD_MEMBER = nodeKinds('JS_METHOD_CLASS_MEMBER', 'JS_METHOD_OBJECT_MEMBER');
const OBJECT_BINDING_REST = nodeKinds('JS_OBJECT_BINDING_PATTERN_REST');
const SPREAD = nodeKinds('JS_SPREAD');
const CHAIN_ELEMENT = nodeKinds('JS_CALL_EXPRESSION', 'JS_STATIC_MEMBER_EXPRESSION', 'JS_COMPUTED_MEMBER_EXPRESSION');

const PROMISE_HANDLERS = ['then', 'catch', 'finally'];
const MATCHERS_HANDLING_PROMISE = [
	// jest matchers
	'resolves',
	'rejects',
	// jest-extended matchers
	'toResolve',
	'toReject',
	// jasmine matchers
	'toBeRejected',
	'toBeRejectedWith',
	'toBeRejectedWithError',
	'toBePending',
	'toBeResolved',
	'toBeResolvedTo',
];

// ---------------------------------------------------------------------------
// ESTree ChainExpression emulation
// ---------------------------------------------------------------------------

/** Whether `node` continues a member/call chain through its raw (unparenthesised) parent. */
function continuesChain(node: Node): boolean {
	const parent = node.parent;
	if (!parent) return false;
	if (STATIC_MEMBER.has(parent) || CALL.has(parent)) return true; // the object/callee slot
	if (COMPUTED_MEMBER.has(parent)) {
		const object = (parent as AnyNode).object as Node | undefined;
		return !!object && object.kind === node.kind && object.text === node.text;
	}
	return false;
}

function hasOptionalLink(node: Node | undefined): boolean {
	let current = node;
	while (current) {
		if (STATIC_MEMBER.has(current)) {
			if ((current as AnyNode).operatorToken === '?.') return true;
		} else if (COMPUTED_MEMBER.has(current) || CALL.has(current)) {
			if ((current as AnyNode).optionalChainToken) return true;
		} else {
			return false;
		}
		current = (current as AnyNode).object ?? (current as AnyNode).callee;
	}
	return false;
}

/** Whether ESTree wraps `node` in a `ChainExpression` (outermost element of an optional chain). */
export function isChainTop(node: Node): boolean {
	return CHAIN_ELEMENT.has(node) && !continuesChain(node) && hasOptionalLink(node);
}

// ---------------------------------------------------------------------------
// Upstream node-utils equivalents
// ---------------------------------------------------------------------------

/**
 * Upstream `findClosestCallExpressionNode(node, true)`: the closest call
 * expression reached by climbing only through left-hand-side expressions.
 */
export function closestCallExpression(node: Node): Node | undefined {
	let current: Node = node;
	for (let depth = 0; depth < 200; depth++) {
		if (CALL.has(current)) return current;
		if (isChainTop(current)) return undefined; // ESTree parent is a ChainExpression
		const parent = esParent(current);
		if (!parent || !VALID_LEFT_HAND_SIDE.has(parent)) return undefined;
		current = parent;
	}
	return undefined;
}

/** Upstream `findClosestFunctionExpressionNode`: the closest enclosing function (incl. methods). */
export function closestFunction(node: Node): Node | undefined {
	if (FUNCTION_LIKE.has(node)) return node;
	return node.ancestors().find((a) => FUNCTION_LIKE.has(a));
}

/** The raw CST child of `parent` on the path from `node` (node itself when it's a direct child). */
function rawChildOf(node: Node, parent: Node): Node {
	let current = node;
	while (current.parent && current.parent.kind !== parent.kind) current = current.parent;
	// several nested nodes of the same kind as `parent` are impossible here
	// (only lists/parens/initializers sit between an ESTree parent and child)
	return current;
}

/** Whether `child` (a raw CST child of `parent`) sits in `parent[field]`. */
function isInSlot(parent: Node, field: string, other: string, child: Node): boolean {
	const slot = (parent as AnyNode)[field] as Node | undefined;
	if (!slot || slot.kind !== child.kind || slot.text !== child.text) return false;
	const otherSlot = (parent as AnyNode)[other] as Node | undefined;
	if (!otherSlot || otherSlot.kind !== child.kind || otherSlot.text !== child.text) return true;
	return sameNode(slot, child);
}

/**
 * Upstream `getRootExpression`: climbs through expressions that evaluate to
 * this expression (conditional branches, `??`/`||`, the right of `&&`, the
 * last expression of a sequence). Parentheses and optional chains are transparent.
 */
export function rootExpression(expression: Node): Node {
	let current = expression;
	for (let depth = 0; depth < 200; depth++) {
		const parent = esParent(current);
		if (!parent) return current;
		if (CONDITIONAL.has(parent)) {
			current = parent;
			continue;
		}
		if (LOGICAL.has(parent)) {
			const operator = (parent as AnyNode).operatorToken as string | undefined;
			if (operator === '??' || operator === '||') {
				current = parent;
				continue;
			}
			if (operator === '&&' && isInSlot(parent, 'right', 'left', rawChildOf(current, parent))) {
				current = parent;
				continue;
			}
			return current;
		}
		if (SEQUENCE.has(parent)) {
			if (isInSlot(parent, 'right', 'left', rawChildOf(current, parent))) {
				current = parent;
				continue;
			}
			return current;
		}
		return current;
	}
	return current;
}

/** Name of a member's property when it is an ESTree Identifier (`a.b`, `a[b]`). */
function memberIdentifierName(member: Node): string | undefined {
	const property = memberProperty(member);
	if (!property) return undefined;
	if (STATIC_MEMBER.has(member)) return property.kind === 'JS_NAME' ? property.text : undefined;
	const id = asIdentifier(property);
	return id ? identName(id) : undefined;
}

function hasPromiseHandlerProperty(node: Node | undefined): boolean {
	if (!node || !MEMBER.has(node)) return false;
	const name = memberIdentifierName(node);
	return !!name && PROMISE_HANDLERS.includes(name);
}

/** Upstream `hasChainedPromiseHandler`. */
function hasChainedPromiseHandler(node: Node): boolean {
	const parent = esParent(node);
	if (parent && CALL.has(parent)) {
		const grandParent = esParent(parent);
		return !!grandParent && hasPromiseHandlerProperty(grandParent);
	}
	return hasPromiseHandlerProperty(parent);
}

/** Upstream `hasClosestExpectHandlesPromise`. */
function hasClosestExpectHandlesPromise(node: Node): boolean {
	let current: Node | undefined = node;
	while (current) {
		const parent = esParent(current);
		if (CALL.has(current) && parent && MEMBER.has(parent)) {
			const c = callee(current);
			if (isIdentifier(c, 'expect') || isIdentifier(c, 'expectAsync')) {
				const name = memberIdentifierName(parent);
				return !!name && MATCHERS_HANDLING_PROMISE.includes(name);
			}
		}
		current = parent;
	}
	return false;
}

function isPromiseStatic(call: Node, name: string): boolean {
	const c = callee(call);
	if (!c || !MEMBER.has(c)) return false;
	return isIdentifier(memberObject(c), 'Promise') && memberIdentifierName(c) === name;
}

/** Upstream `isPromisesArrayResolved`. */
function isPromisesArrayResolved(node: Node): boolean {
	const call = closestCallExpression(node);
	if (!call) return false;
	const array = esParent(call);
	if (!array || !ARRAY_EXPR.has(array)) return false;
	const outer = esParent(array);
	return !!outer && CALL.has(outer) && (isPromiseStatic(outer, 'all') || isPromiseStatic(outer, 'allSettled'));
}

const BOGUS_EXPR = nodeKinds('JS_BOGUS_EXPRESSION');

/**
 * An `await` expression, or the bogus expression Biome parses for an `await`
 * in a non-async function (e.g. after a fix inserted it): ESLint's fix loop
 * stops on the parse error, so it counts as awaited.
 */
function isAwaitLike(node: Node): boolean {
	if (AWAIT.has(node)) return true;
	return BOGUS_EXPR.has(node) && firstToken(node)?.kind === 'AWAIT_KW';
}

/**
 * Upstream `isPromiseHandled` for an identifier (reference or member name):
 * awaited, returned (incl. arrow expression bodies), chained with
 * `then`/`catch`/`finally`, passed to `Promise.all`/`allSettled`, or asserted
 * with an async `expect` matcher, directly or through its call's root expression.
 */
export function isPromiseHandled(identifier: Node): boolean {
	const call = closestCallExpression(identifier);
	const suspicious = call ? [identifier, rootExpression(call)] : [identifier];
	return suspicious.some((node) => {
		const parent = esParent(node);
		if (!parent) return false;
		if (isAwaitLike(parent)) return true;
		if (ARROW.has(parent) || RETURN_STMT.has(parent)) return true;
		if (hasClosestExpectHandlesPromise(parent)) return true;
		if (hasChainedPromiseHandler(node)) return true;
		return isPromisesArrayResolved(node);
	});
}

/**
 * Upstream `getVariableReferences(context, call.parent)`: when `call` is the
 * initializer of a variable declarator, the references of the first declared
 * variable (excluding the declaration itself), else none.
 */
export function promiseVariableReferences(model: SemanticModel, call: Node): Node[] {
	if (isChainTop(call)) return [];
	const declarator = esParent(call);
	if (!declarator || !VARIABLE_DECLARATOR.has(declarator)) return [];
	const id = (declarator as AnyNode).id as Node | undefined;
	if (!id) return [];
	const first = BINDING_IDENT.has(id) ? id : id.descendants(BINDING_IDENT)[0];
	const binding = bindingOf(model, first);
	if (!binding) return [];
	return binding
		.allReferences()
		.map((r) => r.syntax() as Node)
		.filter((n) => n.kind === 'JS_REFERENCE_IDENTIFIER' || n.kind === 'JS_IDENTIFIER_ASSIGNMENT');
}

// ---------------------------------------------------------------------------
// Fixes
// ---------------------------------------------------------------------------

/**
 * Upstream `getReferenceNode`: the outermost member/call expression reached
 * from `identifier` through member objects/properties and callees/arguments,
 * stopping at an optional chain (ESTree `ChainExpression`).
 */
export function referenceNodeOf(identifier: Node): Node {
	let current = exprOf(identifier);
	for (let depth = 0; depth < 200; depth++) {
		if (isChainTop(current)) return current;
		const parent = esParent(current);
		if (!parent || !(MEMBER.has(parent) || CALL.has(parent))) return current;
		current = parent;
	}
	return current;
}

/**
 * Upstream `addAsyncToFunctionFix`: makes `fn` async. Returns false when `fn`
 * can't be made async by prefixing it (getters, setters, constructors).
 */
export function addAsyncToFunction(fixer: Fixer, fn: Node | undefined): boolean {
	if (!fn || isAsyncFunction(fn)) return true;
	if (FUNCTION.has(fn)) {
		fixer.insertTextBefore(fn, 'async ');
		return true;
	}
	if (METHOD_MEMBER.has(fn)) {
		const star = fn.token('starToken');
		const name = (fn as AnyNode).name as Node | undefined;
		const target = star ?? name;
		if (!target) return false;
		fixer.insertTextBefore(target, 'async ');
		return true;
	}
	return false;
}

// ---------------------------------------------------------------------------
// Value resolution (wrappers, aliases, destructuring) through bindings
// ---------------------------------------------------------------------------

const MAX_DEPTH = 24;

/** Key of a node for per-file memo tables (its kind and source range). */
export function nodeKey(node: Node): string {
	const r = textRange(node);
	return `${node.kind}@${r.start}:${r.end}`;
}

/** Resolves the binding of a reference/binding identifier to the value it's declared with. */
function resolveBindingValue(model: SemanticModel, ident: Node, depth: number): Node | undefined {
	const binding = bindingOf(model, ident);
	if (!binding) return undefined;
	const decl = binding.syntax() as Node;
	const parent = decl.parent;
	if (!parent) return undefined;
	// function declaration (or a named function expression's own name)
	if (FUNCTION_DECL.has(parent) || FUNCTION_EXPR.has(parent)) return parent;
	if (VARIABLE_DECLARATOR.has(parent)) {
		return resolveValue(model, (parent as AnyNode).initializer?.expression, depth + 1);
	}
	// destructuring: collect the property path up to the declarator
	const path: (string | null)[] = [];
	let node: Node = decl;
	for (let i = 0; i < MAX_DEPTH; i++) {
		const p: Node | undefined = node.parent;
		if (!p) return undefined;
		if (VARIABLE_DECLARATOR.has(p)) {
			let value = resolveValue(model, (p as AnyNode).initializer?.expression, depth + 1);
			for (const key of path.reverse()) {
				if (key === null) continue; // rest element: the object itself
				value = value && resolveProperty(model, value, key, depth + 1);
			}
			return value;
		}
		if (OBJECT_BINDING_SHORTHAND.has(p)) {
			path.push(node.text);
		} else if (OBJECT_BINDING_PROPERTY.has(p)) {
			const key = (p as AnyNode).member as Node | undefined;
			if (!key || !LITERAL_MEMBER_NAME.has(key)) return undefined;
			path.push(identName(key));
		} else if (OBJECT_BINDING_REST.has(p)) {
			path.push(null);
		} else {
			return undefined;
		}
		const pattern: Node | undefined = p.parent?.parent;
		if (!pattern || !OBJECT_BINDING_PATTERN.has(pattern)) return undefined;
		node = pattern;
	}
	return undefined;
}

/** Name of an object member's key when it's static. */
function objectMemberName(member: Node): string | undefined {
	const name = (member as AnyNode).name as Node | undefined;
	if (!name) return undefined;
	if (LITERAL_MEMBER_NAME.has(name)) return identName(name);
	if (name.kind === 'JS_REFERENCE_IDENTIFIER') return name.text;
	return undefined;
}

/** The value of property `key` of the object expression `object` (last definition wins). */
function resolveProperty(model: SemanticModel, object: Node, key: string, depth: number): Node | undefined {
	if (depth > MAX_DEPTH || !OBJECT_EXPR.has(object)) return undefined;
	const members = [...((object as AnyNode).members as readonly Node[])].reverse();
	for (const member of members) {
		if (SPREAD.has(member)) {
			const spread = resolveValue(model, (member as AnyNode).argument, depth + 1);
			const found = spread && resolveProperty(model, spread, key, depth + 1);
			if (found) return found;
			continue;
		}
		if (objectMemberName(member) !== key) continue;
		if (PROPERTY_MEMBER.has(member)) return resolveValue(model, (member as AnyNode).value, depth + 1);
		if (SHORTHAND_PROPERTY_MEMBER.has(member)) {
			const ref = (member as AnyNode).name as Node | undefined;
			return ref ? resolveBindingValue(model, ref, depth + 1) : undefined;
		}
		if (METHOD_MEMBER.has(member)) return member;
		return undefined;
	}
	return undefined;
}

/**
 * Resolves an expression to the function or object literal it evaluates to,
 * following identifier bindings (declarations, aliases, destructuring),
 * member accesses on object literals and calls of resolvable functions.
 */
export function resolveValue(model: SemanticModel, expression: Node | undefined, depth = 0): Node | undefined {
	if (depth > MAX_DEPTH) return undefined;
	const node = unwrapExpression(expression);
	if (!node) return undefined;
	if (FUNCTION_LIKE.has(node) || OBJECT_EXPR.has(node)) return node;
	if (IDENT_EXPR.has(node)) {
		const ref = (node as AnyNode).name as Node | undefined;
		return ref ? resolveBindingValue(model, ref, depth + 1) : undefined;
	}
	if (MEMBER.has(node)) {
		const key = memberPropertyName(node);
		if (key === undefined) return undefined;
		const object = resolveValue(model, (node as AnyNode).object, depth + 1);
		return object && resolveProperty(model, object, key, depth + 1);
	}
	if (CALL.has(node)) {
		const fn = resolveValue(model, (node as AnyNode).callee, depth + 1);
		if (!fn || !FUNCTION_LIKE.has(fn)) return undefined;
		return resolveValue(model, functionReturnedExpression(fn), depth + 1);
	}
	return undefined;
}

/** Resolves an expression to the function it evaluates to. */
export function resolveFunction(model: SemanticModel, expression: Node | undefined): Node | undefined {
	const value = resolveValue(model, expression);
	return value && FUNCTION_LIKE.has(value) ? value : undefined;
}

/**
 * Upstream `getInnermostReturningFunction` seen from the function: the
 * deepest identifier of the first top-level returned expression (or arrow
 * expression body), with the returned expression (`await` stripped).
 */
export function returnedCall(fn: Node): { expression: Node; identifier: Node } | undefined {
	let returned = functionReturnedExpression(fn);
	if (returned && AWAIT.has(returned)) returned = unwrapParens((returned as AnyNode).argument as Node | undefined);
	if (!returned) return undefined;
	const identifier = deepestIdentifier(returned);
	return identifier ? { expression: returned, identifier } : undefined;
}

/**
 * Per-file wrapper detection (upstream `functionWrappersNames`, §4.4): a
 * function is a wrapper when its returned expression's deepest identifier is
 * a wrapped target (`isTarget`). Callees are resolved to their declaration
 * through bindings instead of being matched by name in traversal order.
 */
export class WrapperResolver {
	private wrappers: Set<string> | undefined;

	constructor(
		private readonly root: Node,
		private readonly model: SemanticModel,
		private readonly isTarget: (returned: Node, identifier: Node) => boolean,
	) {}

	private wrapperKeys(): Set<string> {
		if (!this.wrappers) {
			this.wrappers = new Set();
			for (const fn of this.root.descendants(FUNCTION_LIKE)) {
				const r = returnedCall(fn);
				if (r && this.isTarget(r.expression, r.identifier)) this.wrappers.add(nodeKey(fn));
			}
		}
		return this.wrappers;
	}

	get hasWrappers(): boolean {
		return this.wrapperKeys().size > 0;
	}

	isWrapperFunction(fn: Node | undefined): boolean {
		if (!fn) return false;
		const keys = this.wrapperKeys();
		return keys.size > 0 && keys.has(nodeKey(fn));
	}

	/** Whether `expression` (a callee, or any expression) evaluates to a wrapper function. */
	isWrapper(expression: Node | undefined): boolean {
		if (!this.hasWrappers) return false;
		return this.isWrapperFunction(resolveFunction(this.model, expression));
	}
}
