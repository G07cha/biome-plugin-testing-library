import { BLOCK, CALL, MEMBER } from '../cst/kinds';
import {
	type AnyNode,
	callArgs,
	identName,
	memberObject,
	type Node,
	propertyIdentifier,
	unwrapParens,
} from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import { ASYNC_UTIL_TRIGGERS } from '../testing-library/triggers';
import {
	insertionAnchorAfter,
	movedStatementText,
	statementIndentOf,
	waitForCallOf,
} from '../testing-library/wait-for';

/** Upstream `getExpectArgument`: first argument of `expect(x)` in `expect(x).matcher(…)`. */
function expectArgument(expression: Node | undefined): Node | undefined {
	const call = unwrapParens(expression) as Node;
	if (!CALL.has(call)) return undefined;
	const callee = unwrapParens((call as AnyNode).callee as Node);
	if (!MEMBER.has(callee)) return undefined;
	const object = memberObject(callee);
	if (!object || !CALL.has(object)) return undefined;
	return callArgs(object)[0];
}

export default defineTestingLibraryRule({
	name: 'no-wait-for-multiple-assertions',
	biomeName: 'noWaitForMultipleAssertions',
	description: 'Disallow the use of multiple `expect` calls inside `waitFor`',
	notes: [
		"The fix moves the duplicate assertion together with its comments (leading comment lines and a trailing same-line comment). When the `waitFor` call is an expression statement, the assertion is inserted after the whole statement, so a trailing `//` comment can no longer swallow the statement's `;`.",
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
		noWaitForMultipleAssertion: 'Avoid using multiple assertions within `waitFor` callback',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: ['JS_ARROW_FUNCTION_EXPRESSION', 'JS_FUNCTION_EXPRESSION'],
	triggers: () => ASYNC_UTIL_TRIGGERS,
	create:
		({ detector, report }) =>
		(fn) => {
			const body = (fn as AnyNode).body as Node | undefined;
			if (!body || !BLOCK.has(body)) return;
			const call = waitForCallOf(detector, fn);
			if (!call) return;

			const byArgument = new Map<string, Node[]>();
			for (const statement of (body as AnyNode).statements as readonly Node[]) {
				const id = propertyIdentifier(statement);
				if (!id || identName(id) !== 'expect') continue;
				const argument = expectArgument((statement as AnyNode).expression);
				if (!argument) continue;
				const list = byArgument.get(argument.text) ?? [];
				list.push(statement);
				byArgument.set(argument.text, list);
			}

			for (const statements of byArgument.values()) {
				for (const statement of statements.slice(1)) {
					report({
						node: statement,
						messageId: 'noWaitForMultipleAssertion',
						fix: (fixer) => {
							const indent = statementIndentOf(call);
							return fixer
								.removeNode(statement)
								.insertTextAfter(insertionAnchorAfter(call), `\n${indent}${movedStatementText(statement, indent)}`);
						},
					});
				}
			}
		},
});
