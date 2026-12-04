import { ARROW, AWAIT, CALL, EXPRESSION_STATEMENT, FUNCTION_EXPR } from '../cst/kinds';
import {
	type Element,
	esParent,
	firstToken,
	indentationOf,
	lastToken,
	type Node,
	propertyIdentifier,
} from '../cst/nav';
import type { Detector } from './detector';

// Helpers shared by the `no-wait-for-*` rules: locating `waitFor` callbacks and
// moving statements out of them (§4.6).

/**
 * Upstream selectors `CallExpression > ArrowFunctionExpression` /
 * `CallExpression > FunctionExpression` + `isAsyncUtil(getPropertyIdentifierNode(call), ['waitFor'])`.
 * Returns the call when `fn` is a direct child of a call whose chain root is `waitFor`.
 */
export function waitForCallOf(detector: Detector, fn: Node): Node | undefined {
	if (!ARROW.has(fn) && !FUNCTION_EXPR.has(fn)) return undefined;
	const call = esParent(fn);
	if (!call || !CALL.has(call)) return undefined;
	const id = propertyIdentifier(call);
	if (!id || !detector.isAsyncUtil(id, ['waitFor'])) return undefined;
	return call;
}

/** Upstream fix target: the `await` expression around the call, or the call. */
export function awaitedTarget(call: Node): Node {
	const parent = esParent(call);
	return parent && AWAIT.has(parent) ? parent : call;
}

/** The comments in front of `el` (its first token's leading comments). */
export function leadingCommentTexts(el: Element): string[] {
	const tok = firstToken(el);
	return tok ? tok.leadingComments().map((c) => c.text) : [];
}

/** The trailing trivia text after `el` on its last line (e.g. ` // comment`), trimmed at the end. */
export function trailingCommentText(el: Element): string {
	const tok = lastToken(el);
	if (!tok) return '';
	let s = '';
	for (const p of tok.trailingTrivia()) s += p.text;
	return s.trimEnd();
}

/**
 * Text of a statement to be moved elsewhere, with its leading comments (each on
 * its own line, indented with `indent`) and its trailing same-line comment.
 */
export function movedStatementText(statement: Node, indent: string): string {
	const comments = leadingCommentTexts(statement);
	let text = '';
	for (const c of comments) text += `${c}\n${indent}`;
	return text + statement.text + trailingCommentText(statement);
}

/** Indentation of the statement that contains `node` (upstream: indentation of its start line). */
export function statementIndentOf(node: Node): string {
	const statement = [node, ...node.ancestors()].find(
		(a) => a.kind.endsWith('_STATEMENT') || a.kind.endsWith('_DECLARATION'),
	);
	return statement ? indentationOf(statement) : '';
}

/**
 * Where statements moved *after* a `waitFor` call go: after its expression
 * statement when it is one (so a moved trailing `//` comment can't swallow the
 * `;`), else right after the call (upstream).
 */
export function insertionAnchorAfter(call: Node): Node {
	const parent = esParent(awaitedTarget(call));
	return parent && EXPRESSION_STATEMENT.has(parent) ? parent : call;
}
