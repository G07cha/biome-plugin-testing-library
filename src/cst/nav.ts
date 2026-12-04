import type { AnyJsAstNode, JsAstElement, JsAstToken } from '../runtime/api';
import {
	ARROW,
	AWAIT,
	BLOCK,
	CALL,
	COMPUTED_MEMBER,
	ESTREE_TRANSPARENT,
	EXPRESSION_STATEMENT,
	FUNCTION_LIKE,
	IDENT_EXPR,
	IDENTIFIER_LIKE,
	LITERAL_MEMBER_NAME,
	PAREN,
	RETURN,
	STATIC_MEMBER,
	STRING_LITERAL_EXPR,
	TEMPLATE_CHUNK_ELEMENT,
	TEMPLATE_EXPR,
	TS_WRAPPER,
} from './kinds';

export type Node = AnyJsAstNode;
export type Token = JsAstToken;
export type Element = JsAstElement;

/** Untyped field access for nodes whose kind was checked through a kind set. */
export type AnyNode = any;

export function isNode(el: Element | undefined | null): el is Node {
	return !!el && typeof (el as Node).children === 'function';
}

export function isToken(el: Element | undefined | null): el is Token {
	return !!el && typeof (el as Node).children !== 'function';
}

// ---------------------------------------------------------------------------
// Expression unwrapping and ESTree-equivalent navigation
// ---------------------------------------------------------------------------

/** Strips parentheses (ESTree has no parenthesized expression node). */
export function unwrapParens<T extends Node | undefined>(node: T): T {
	let current: Node | undefined = node;
	while (current && PAREN.has(current)) current = (current as AnyNode).expression;
	return current as T;
}

/** Strips parentheses and TS wrappers (`as`, `satisfies`, `!`, `<T>x`). */
export function unwrapExpression<T extends Node | undefined>(node: T): T {
	let current: Node | undefined = node;
	while (current && (PAREN.has(current) || TS_WRAPPER.has(current))) {
		current = (current as AnyNode).expression;
	}
	return current as T;
}

/**
 * The parent in ESTree terms: skips lists, parentheses, `JS_CALL_ARGUMENTS`,
 * `JS_INITIALIZER_CLAUSE` and `JS_IDENTIFIER_EXPRESSION`.
 */
export function esParent(node: Element): Node | undefined {
	let parent = node.parent;
	while (parent && ESTREE_TRANSPARENT.has(parent)) parent = parent.parent;
	return parent;
}

/**
 * The node standing for an expression in ESTree terms: a reference identifier's
 * `JS_IDENTIFIER_EXPRESSION` wrapper, or the node itself.
 */
export function exprOf(node: Node): Node {
	if (node.kind === 'JS_REFERENCE_IDENTIFIER' && IDENT_EXPR.has(node.parent)) {
		return node.parent;
	}
	return node;
}

/** The child of `ancestor` on the path to `node` (ESTree-style, skipping transparent nodes). */
export function esChildOf(node: Node, ancestor: Node): Node | undefined {
	let current: Node | undefined = node;
	while (current) {
		const parent = esParent(current);
		if (parent && sameNode(parent, ancestor)) return current;
		current = parent;
	}
	return undefined;
}

// ---------------------------------------------------------------------------
// Identifiers
// ---------------------------------------------------------------------------

/**
 * Returns the identifier node if `node` is an ESTree `Identifier`
 * (unwrapping `JS_IDENTIFIER_EXPRESSION` and parentheses), else undefined.
 */
export function asIdentifier(node: Node | undefined): Node | undefined {
	const n = unwrapParens(node);
	if (!n) return undefined;
	if (IDENT_EXPR.has(n)) return (n as AnyNode).name ?? undefined;
	if (IDENTIFIER_LIKE.has(n)) {
		if (LITERAL_MEMBER_NAME.has(n) && n.token('value')?.kind !== 'IDENT') return undefined;
		return n;
	}
	return undefined;
}

export function isIdentifier(node: Node | undefined, name?: string): boolean {
	const id = asIdentifier(node);
	return !!id && (name === undefined || identName(id) === name);
}

/** Name of an identifier-like node. */
export function identName(node: Node): string {
	if (LITERAL_MEMBER_NAME.has(node)) {
		const tok = node.token('value');
		if (tok && tok.kind !== 'IDENT') return unquote(tok.text);
		return tok?.text ?? node.text;
	}
	return node.text;
}

export function unquote(text: string): string {
	if (text.length >= 2 && (text[0] === '"' || text[0] === "'" || text[0] === '`')) {
		return text.slice(1, -1);
	}
	return text;
}

// ---------------------------------------------------------------------------
// Literals
// ---------------------------------------------------------------------------

/** Value of a string literal or a template literal without substitutions (raw). */
export function stringValue(node: Node | undefined): string | undefined {
	const n = unwrapParens(node);
	if (!n) return undefined;
	if (STRING_LITERAL_EXPR.has(n)) {
		const tok = n.token('valueToken');
		return tok ? unquote(tok.text) : undefined;
	}
	if (TEMPLATE_EXPR.has(n) && !(n as AnyNode).tag) {
		const elements = (n as AnyNode).elements as readonly Node[];
		if (elements.length === 0) return '';
		if (elements.length === 1 && TEMPLATE_CHUNK_ELEMENT.has(elements[0])) {
			return (elements[0] as AnyNode).templateChunkToken as string;
		}
	}
	return undefined;
}

export function isStringNode(node: Node | undefined, value?: string): boolean {
	const v = stringValue(node);
	return v !== undefined && (value === undefined || v === value);
}

// ---------------------------------------------------------------------------
// Members and calls
// ---------------------------------------------------------------------------

/** Object of a static or computed member expression (parens stripped). */
export function memberObject(member: Node): Node | undefined {
	return unwrapParens((member as AnyNode).object);
}

/**
 * Property node of a member expression: the `JS_NAME` of `a.b`, or the
 * (paren-stripped) expression of `a[b]`.
 */
export function memberProperty(member: Node): Node | undefined {
	if (STATIC_MEMBER.has(member)) return member.member ?? undefined;
	if (COMPUTED_MEMBER.has(member)) return unwrapParens(member.member);
	return undefined;
}

/** ESTree `getPropertyName`: static name, or computed string/template literal value. */
export function memberPropertyName(member: Node): string | undefined {
	if (STATIC_MEMBER.has(member)) {
		const m = member.member;
		return m && m.kind === 'JS_NAME' ? m.text : undefined;
	}
	if (COMPUTED_MEMBER.has(member)) {
		const prop = unwrapParens(member.member);
		const s = stringValue(prop);
		if (s !== undefined) return s;
		if (prop?.kind === 'JS_NUMBER_LITERAL_EXPRESSION') return prop.text;
	}
	return undefined;
}

/** Name of a static (non-computed) member's property identifier. */
export function staticMemberName(member: Node | undefined): string | undefined {
	if (!member || !STATIC_MEMBER.has(member)) return undefined;
	const m = member.member;
	return m && m.kind === 'JS_NAME' ? m.text : undefined;
}

export function callee(call: Node): Node | undefined {
	return unwrapParens((call as AnyNode).callee);
}

/** Call/new arguments with parentheses stripped. */
export function callArgs(call: Node): Node[] {
	const args = (call as AnyNode).arguments;
	if (!args) return [];
	return (args.args as readonly Node[]).map((a) => unwrapParens(a));
}

// ---------------------------------------------------------------------------
// Chains (upstream getDeepestIdentifierNode / getPropertyIdentifierNode / getReferenceNode)
// ---------------------------------------------------------------------------

/**
 * Deepest identifier of an expression chain:
 * `rtl.within(x).getByRole('a')` → `getByRole`.
 */
export function deepestIdentifier(node: Node | undefined): Node | undefined {
	const n = unwrapParens(node);
	if (!n) return undefined;
	const id = asIdentifier(n);
	if (id) return id;
	if (STATIC_MEMBER.has(n)) return n.member && n.member.kind === 'JS_NAME' ? n.member : undefined;
	if (COMPUTED_MEMBER.has(n)) return asIdentifier(n.member);
	if (CALL.has(n)) return deepestIdentifier(n.callee);
	if (AWAIT.has(n)) return deepestIdentifier(n.argument);
	return undefined;
}

/**
 * Root identifier of an expression chain:
 * `rtl.within(x).getByRole('a')` → `rtl`.
 */
export function propertyIdentifier(node: Node | undefined): Node | undefined {
	const n = unwrapParens(node);
	if (!n) return undefined;
	const id = asIdentifier(n);
	if (id) return id;
	if (STATIC_MEMBER.has(n) || COMPUTED_MEMBER.has(n)) return propertyIdentifier(n.object);
	if (CALL.has(n)) return propertyIdentifier(n.callee);
	if (EXPRESSION_STATEMENT.has(n)) return propertyIdentifier(n.expression);
	if (AWAIT.has(n)) return propertyIdentifier(n.argument);
	return undefined;
}

/**
 * Outermost member/call expression containing `node`, climbing while the
 * ESTree parent is a member or call expression (incl. as an argument).
 */
export function referenceNode(node: Node): Node {
	let current = exprOf(node);
	for (;;) {
		const parent = esParent(current);
		if (parent && (STATIC_MEMBER.has(parent) || COMPUTED_MEMBER.has(parent) || CALL.has(parent))) {
			current = parent;
			continue;
		}
		return current;
	}
}

// ---------------------------------------------------------------------------
// Functions
// ---------------------------------------------------------------------------

export function enclosingFunction(node: Node): Node | undefined {
	return node.ancestors().find((a) => FUNCTION_LIKE.has(a));
}

export function isAsyncFunction(fn: Node): boolean {
	try {
		return !!fn.token('asyncToken');
	} catch {
		return false;
	}
}

/** Statements of a function body or block, if it has one. */
export function bodyStatements(node: Node | undefined): Node[] {
	if (!node) return [];
	if (BLOCK.has(node)) return [...((node as AnyNode).statements as readonly Node[])];
	const body = (node as AnyNode).body as Node | undefined;
	if (body && BLOCK.has(body)) return [...((body as AnyNode).statements as readonly Node[])];
	return [];
}

/**
 * Upstream getFunctionReturnStatementNode: the argument of the first top-level
 * `return` in the body, or the expression body of an arrow function.
 */
export function functionReturnedExpression(fn: Node): Node | undefined {
	const body = (fn as AnyNode).body as Node | undefined;
	if (!body) return undefined;
	if (BLOCK.has(body)) {
		const ret = bodyStatements(body).find((s) => RETURN.has(s));
		return ret ? unwrapParens((ret as AnyNode).argument) : undefined;
	}
	if (ARROW.has(fn)) return unwrapParens(body);
	return undefined;
}

// ---------------------------------------------------------------------------
// Tokens and trivia
// ---------------------------------------------------------------------------

export function tokens(node: Node): Token[] {
	const out: Token[] = [];
	const visit = (el: Element) => {
		if (isNode(el)) for (const c of el.childrenWithTokens()) visit(c);
		else out.push(el);
	};
	visit(node);
	return out;
}

export function firstToken(el: Element): Token | undefined {
	let current: Element | undefined = el;
	while (current && isNode(current)) current = current.childrenWithTokens()[0];
	return current;
}

export function lastToken(el: Element): Token | undefined {
	let current: Element | undefined = el;
	while (current && isNode(current)) {
		const c = current.childrenWithTokens();
		current = c[c.length - 1];
	}
	return current;
}

function triviaText(pieces: readonly { text: string }[]): string {
	let s = '';
	for (const p of pieces) s += p.text;
	return s;
}

export function leadingTriviaText(el: Element): string {
	return triviaText(el.leadingTrivia());
}

export function trailingTriviaText(el: Element): string {
	return triviaText(el.trailingTrivia());
}

/** Indentation (whitespace after the last newline) in front of `el`. */
export function indentationOf(el: Element): string {
	const tok = firstToken(el);
	if (!tok) return '';
	const lead = leadingTriviaText(tok);
	const nl = lead.lastIndexOf('\n');
	const tail = nl === -1 ? lead : lead.slice(nl + 1);
	return /^[ \t]*/.exec(tail)?.[0] ?? '';
}

// ---------------------------------------------------------------------------
// Ranges and identity (the runtime exposes no ranges or stable identity, V12)
// ---------------------------------------------------------------------------

interface ChildEntry {
	kind: string;
	text: string;
	lead: string;
	trail: string;
	/** Full start (including leading trivia). */
	offset: number;
}

/**
 * Per-file cache of each parent's children with their full starts, keyed by
 * `depth|kind|fullStart` of the parent. Two distinct nodes share a key only if both
 * are empty, and then their children's offsets are identical anyway. Reset on every
 * root visit (`resetRangeCache`), since module state can outlive a file (fix rounds).
 */
let childCache = new Map<string, ChildEntry[]>();

/** Clears the range cache; called on every root visit. */
export function resetRangeCache(): void {
	childCache = new Map();
}

function childEntries(parent: Element, depth: number, parentStart: number): ChildEntry[] {
	const key = `${depth}|${parent.kind}|${parentStart}`;
	let entries = childCache.get(key);
	if (entries) return entries;
	entries = [];
	let offset = parentStart;
	for (const child of (parent as Node).childrenWithTokens()) {
		const lead = leadingTriviaText(child);
		const text = child.text;
		const trail = trailingTriviaText(child);
		entries.push({ kind: child.kind, text, lead, trail, offset });
		offset += lead.length + text.length + trail.length;
	}
	childCache.set(key, entries);
	return entries;
}

/** Full start of `el` (including leading trivia) given its ancestors, nearest first. */
function fullStartIn(el: Element, ancestors: readonly Element[], index: number): number {
	const parent = ancestors[index];
	if (!parent) return 0;
	const depth = ancestors.length - index - 1;
	const parentStart = fullStartIn(parent, ancestors, index + 1);
	const kind = el.kind;
	const text = el.text;
	const lead = leadingTriviaText(el);
	const trail = trailingTriviaText(el);
	for (const e of childEntries(parent, depth, parentStart)) {
		if (e.kind === kind && e.text === text && e.lead === lead && e.trail === trail) return e.offset;
	}
	return parentStart;
}

/** Offset of the start of `el` including its leading trivia, in UTF-16 units. */
function fullStart(el: Element): number {
	const ancestors: Element[] = [];
	for (let p = el.parent; p; p = p.parent) ancestors.push(p);
	return fullStartIn(el, ancestors, 0);
}

export interface Range {
	start: number;
	end: number;
}

/**
 * Trimmed source range of `el`, computed from trivia and text lengths.
 * Byte-identical sibling subtrees resolve to the first one.
 */
export function textRange(el: Element): Range {
	const start = fullStart(el) + leadingTriviaText(el).length;
	return { start, end: start + el.text.length };
}

export function sameNode(a: Element | undefined, b: Element | undefined): boolean {
	if (!a || !b) return false;
	if (a.kind !== b.kind || a.text !== b.text) return false;
	const ra = textRange(a);
	const rb = textRange(b);
	return ra.start === rb.start && ra.end === rb.end;
}

/** Whether `inner` is `outer` or inside it. */
export function isWithin(inner: Element, outer: Element): boolean {
	const ri = textRange(inner);
	const ro = textRange(outer);
	return ri.start >= ro.start && ri.end <= ro.end;
}

export function isBefore(a: Element, b: Element): boolean {
	return textRange(a).start < textRange(b).start;
}
