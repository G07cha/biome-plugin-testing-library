import {
	ARROW,
	ASSIGNMENT_EXPR,
	BLOCK,
	CALL,
	EXPRESSION_STATEMENT,
	MEMBER,
	SEQUENCE,
	STATIC_MEMBER,
	VARIABLE_STATEMENT,
} from '../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	identName,
	leadingTriviaText,
	type Node,
	propertyIdentifier,
	type Token,
	textRange,
	tokens,
	trailingTriviaText,
	unwrapParens,
} from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import type { Detector } from '../testing-library/detector';
import { awaitedTarget, movedStatementText, statementIndentOf, waitForCallOf } from '../testing-library/wait-for';

function isSideEffectUtil(detector: Detector, id: Node): boolean {
	return detector.isFireEventUtil(id) || detector.isUserEventUtil(id) || detector.isRenderUtil(id);
}

/** Upstream `isRenderInAssignmentExpression`. */
function isRenderAssignment(detector: Detector, node: Node | undefined): boolean {
	if (!node || !ASSIGNMENT_EXPR.has(node)) return false;
	const id = propertyIdentifier((node as AnyNode).right as Node | undefined);
	return !!id && detector.isRenderUtil(id);
}

/** ESTree `SequenceExpression.expressions` (flattened, parens stripped). */
function sequenceExpressions(node: Node): Node[] {
	const out: Node[] = [];
	let current: Node | undefined = node;
	const rights: Node[] = [];
	while (current && SEQUENCE.has(current)) {
		const right = unwrapParens((current as AnyNode).right as Node | undefined);
		if (right) rights.unshift(right);
		current = (current as AnyNode).left as Node | undefined;
	}
	const left = unwrapParens(current);
	if (left) out.push(left);
	return [...out, ...rights];
}

function declarators(statement: Node): Node[] {
	const declaration = (statement as AnyNode).declaration as Node | undefined;
	if (!declaration) return [];
	return [...((declaration as AnyNode).declarators as readonly Node[])];
}

/** Upstream `getSideEffectNodes` predicate for one statement of the callback body. */
function isSideEffectStatement(detector: Detector, statement: Node): boolean {
	if (VARIABLE_STATEMENT.has(statement)) {
		return declarators(statement).some((d) => {
			if (detector.isRenderVariableDeclarator(d)) return true;
			const init = unwrapParens((d as AnyNode).initializer?.expression as Node | undefined);
			if (!init || !CALL.has(init)) return false;
			const id = propertyIdentifier(init);
			return !!id && isSideEffectUtil(detector, id);
		});
	}
	if (!EXPRESSION_STATEMENT.has(statement)) return false;
	if (isRenderAssignment(detector, unwrapParens((statement as AnyNode).expression as Node | undefined))) return true;
	const id = propertyIdentifier(statement);
	return !!id && isSideEffectUtil(detector, id);
}

/** Upstream `hasThenProperty(call.callee)`: `x.then` or `x[then]`. */
function isThenCall(call: Node): boolean {
	const callee = unwrapParens((call as AnyNode).callee as Node | undefined);
	if (!callee || !MEMBER.has(callee)) return false;
	const property = STATIC_MEMBER.has(callee) ? (callee as AnyNode).member : asIdentifier((callee as AnyNode).member);
	return !!property && identName(property) === 'then';
}

/** The token right after `node` within its enclosing statement (upstream `getTokenAfter`). */
function tokenAfter(node: Node): Token | undefined {
	const container = node.ancestors().find((a) => a.kind.endsWith('_STATEMENT'));
	if (!container) return undefined;
	const end = textRange(node).end;
	// `textRange` is trimmed: the container's first token starts at its start.
	let offset = textRange(container).start;
	let first = true;
	for (const tok of tokens(container)) {
		const start = first ? offset : offset + leadingTriviaText(tok).length;
		first = false;
		if (start >= end) return tok;
		offset = start + tok.text.length + trailingTriviaText(tok).length;
	}
	return undefined;
}

export default defineTestingLibraryRule({
	name: 'no-wait-for-side-effects',
	biomeName: 'noWaitForSideEffects',
	description: 'Disallow the use of side effects in `waitFor`',
	notes: [
		'The fix moves the side effect together with its comments (leading comment lines and a trailing same-line comment).',
	],
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		noSideEffectsWaitFor: 'Avoid using side effects within `waitFor` callback',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: ['JS_ARROW_FUNCTION_EXPRESSION', 'JS_FUNCTION_EXPRESSION'],
	create: ({ detector, report }) => {
		const reportBlock = (call: Node, body: Node) => {
			if (isThenCall(call)) return;
			const statements = [...((body as AnyNode).statements as readonly Node[])];
			const sideEffects = statements.filter((s) => isSideEffectStatement(detector, s));
			for (const sideEffect of sideEffects) {
				report({
					node: sideEffect,
					messageId: 'noSideEffectsWaitFor',
					fix: (fixer) => {
						const target = awaitedTarget(call);
						const indent = statementIndentOf(target);
						const text = movedStatementText(sideEffect, indent);
						if (sideEffects.length === 1 && statements.length === 1) {
							// The callback only holds the side effect: replace the whole `waitFor`.
							const after = tokenAfter(target);
							const lineComment = /\/\/[^\n]*$/.test(text);
							fixer.replaceText(target, lineComment ? `${text}\n${indent}` : text);
							if (after?.kind === 'SEMICOLON') fixer.removeToken(after);
							return fixer;
						}
						return fixer.removeNode(sideEffect).insertTextBefore(target, `${text}\n${indent}`);
					},
				});
			}
		};

		const reportImplicitReturn = (call: Node, body: Node) => {
			let matches = false;
			if (CALL.has(body)) {
				const id = propertyIdentifier((body as AnyNode).callee as Node | undefined);
				matches = !!id && isSideEffectUtil(detector, id);
			} else if (ASSIGNMENT_EXPR.has(body)) {
				matches = isRenderAssignment(detector, body);
			} else if (SEQUENCE.has(body)) {
				matches = sequenceExpressions(body).some((e) => isRenderAssignment(detector, e));
			}
			if (!matches) return;
			report({
				node: body,
				messageId: 'noSideEffectsWaitFor',
				fix: (fixer) => fixer.replaceText(awaitedTarget(call), body.text),
			});
		};

		return (fn) => {
			const rawBody = (fn as AnyNode).body as Node | undefined;
			if (!rawBody) return;
			const call = waitForCallOf(detector, fn);
			if (!call) return;
			if (BLOCK.has(rawBody)) {
				reportBlock(call, rawBody);
				return;
			}
			if (ARROW.has(fn)) {
				// ESTree has no parentheses: `() => (a = render())` has an assignment body.
				const body = unwrapParens(rawBody);
				if (body) reportImplicitReturn(call, body);
			}
		};
	},
});
