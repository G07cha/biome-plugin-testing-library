import { CALL, LITERAL_MEMBER_NAME } from '../cst/kinds';
import { asIdentifier, callee, identName, type Node } from '../cst/nav';
import type { NodeKind } from '../runtime/define';

/**
 * CST kinds standing for an ESTree `Identifier` that rules using upstream's
 * `'CallExpression Identifier'` selector visit. Check {@link isEsIdentifier} too
 * (quoted object keys are literals in ESTree).
 */
export const IDENTIFIER_VISIT_KINDS: readonly NodeKind[] = [
	'JS_REFERENCE_IDENTIFIER',
	'JS_NAME',
	'JS_IDENTIFIER_BINDING',
	'JS_IDENTIFIER_ASSIGNMENT',
	'JS_LITERAL_MEMBER_NAME',
];

/** Whether an identifier-like CST node is an ESTree `Identifier`. */
export function isEsIdentifier(node: Node): boolean {
	return !LITERAL_MEMBER_NAME.has(node) || node.token('value')?.kind === 'IDENT';
}

/** Whether `call` is `<name>(…)` with a plain identifier callee. */
export function isCallTo(call: Node, name: string): boolean {
	if (!CALL.has(call)) return false;
	const id = asIdentifier(callee(call));
	return !!id && identName(id) === name;
}

/**
 * Upstream `findClosestCallNode`: `node` itself or its closest ancestor that is
 * a call to `name` (identifier callee).
 */
export function findClosestCall(node: Node, name: string): Node | undefined {
	if (!node.parent) return undefined;
	if (isCallTo(node, name)) return node;
	return node.ancestors().find((a) => !!a.parent && isCallTo(a, name));
}

/** Whether `node` is a descendant of a call expression (`'CallExpression Identifier'`). */
export function hasCallAncestor(node: Node): boolean {
	return node.ancestors().some((a) => CALL.has(a));
}
