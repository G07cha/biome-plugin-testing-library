import {
	ARROW,
	AWAIT,
	CALL,
	FUNCTION_DECL,
	FUNCTION_EXPR,
	LITERAL_MEMBER_NAME,
	OBJECT_BINDING_PATTERN,
	OBJECT_BINDING_PROPERTY,
	OBJECT_BINDING_SHORTHAND,
	VARIABLE_DECLARATOR,
} from '../cst/kinds';
import {
	type AnyNode,
	deepestIdentifier,
	functionReturnedExpression,
	identName,
	type Node,
	unwrapParens,
} from '../cst/nav';
import { bindingOf } from '../semantic/origin';
import type { Detector } from './detector';

// Render-wrapper and render-result resolution (§4.4).
//
// Upstream collects render wrapper *names* while traversing (a function whose
// returned expression is a render call becomes a wrapper once that call has been
// visited) and matches later calls by name. Here the callee is resolved through
// its binding to the declared function, which is then analysed: no order
// dependence, and shadowed or unrelated same-named functions don't match.

/**
 * The function declared by the binding of `ident` (a callee reference):
 * `function f() {}`, or `const f = () => …` / `const f = function () {…}`.
 */
export function declaredFunction(detector: Detector, ident: Node | undefined): Node | undefined {
	const binding = bindingOf(detector.file.model, ident);
	if (!binding) return undefined;
	const decl = binding.syntax();
	const parent = decl.parent;
	if (!parent) return undefined;
	if (FUNCTION_DECL.has(parent)) return parent;
	if (VARIABLE_DECLARATOR.has(parent)) {
		const init = unwrapParens((parent as AnyNode).initializer?.expression as Node | undefined);
		if (init && (ARROW.has(init) || FUNCTION_EXPR.has(init))) return init;
	}
	return undefined;
}

/**
 * Upstream `getInnermostReturningFunction` seen from the function: whether the
 * first top-level `return` (or the arrow expression body) is a render call.
 */
export function isRenderWrapperFunction(detector: Detector, fn: Node): boolean {
	let returned = functionReturnedExpression(fn);
	if (returned && AWAIT.has(returned)) returned = unwrapParens((returned as AnyNode).argument as Node | undefined);
	if (!returned || !CALL.has(returned)) return false;
	const id = deepestIdentifier(returned);
	return !!id && detector.isRenderUtil(id);
}

/** Whether the callee identifier `ident` resolves to a render wrapper function. */
export function isRenderWrapperCallee(detector: Detector, ident: Node): boolean {
	const fn = declaredFunction(detector, ident);
	return !!fn && isRenderWrapperFunction(detector, fn);
}

/** A render util (upstream `isRenderUtil`) or a call of a render wrapper. */
export function isRenderOrWrapperCallee(detector: Detector, ident: Node): boolean {
	return detector.isRenderUtil(ident) || isRenderWrapperCallee(detector, ident);
}

/**
 * Upstream `isRenderVariableDeclarator` extended with render wrappers: the
 * declarator's initializer chain ends in a render (or wrapper) call.
 */
export function isRenderResultDeclarator(detector: Detector, declarator: Node): boolean {
	const init = (declarator as AnyNode).initializer?.expression as Node | undefined;
	if (!init) return false;
	const id = deepestIdentifier(init);
	return !!id && isRenderOrWrapperCallee(detector, id);
}

/**
 * Where the binding of `ident` comes from inside a render result declarator:
 * - `[]` for `const view = render()`
 * - `['container']` for `const { container } = render()` / `{ container: c }`
 * - `['container', 'querySelector']` for `const { container: { querySelector } } = render()`
 *
 * Returns `undefined` when the binding isn't declared by a render (or render
 * wrapper) result declarator. Defaults (`{ container = x }`) are followed.
 */
export function renderResultPath(detector: Detector, ident: Node | undefined): string[] | undefined {
	const binding = bindingOf(detector.file.model, ident);
	if (!binding) return undefined;
	const path: string[] = [];
	let node: Node | undefined = binding.syntax();
	while (node) {
		const parent: Node | undefined = node.parent;
		if (!parent) return undefined;
		if (VARIABLE_DECLARATOR.has(parent)) {
			return isRenderResultDeclarator(detector, parent) ? path.reverse() : undefined;
		}
		if (OBJECT_BINDING_SHORTHAND.has(parent)) {
			path.push(node.text);
		} else if (OBJECT_BINDING_PROPERTY.has(parent)) {
			const key = (parent as AnyNode).member as Node | undefined;
			if (!key || !LITERAL_MEMBER_NAME.has(key)) return undefined;
			path.push(identName(key));
		} else {
			return undefined;
		}
		// property → property list → object pattern
		const pattern: Node | undefined = parent.parent?.parent;
		if (!pattern || !OBJECT_BINDING_PATTERN.has(pattern)) return undefined;
		node = pattern;
	}
	return undefined;
}
