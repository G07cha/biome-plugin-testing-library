import { ARROW, BLOCK, CALL, EXPRESSION_STATEMENT, FUNCTION_EXPR, MEMBER, RETURN, STATIC_MEMBER } from '../cst/kinds';
import { type AnyNode, bodyStatements, callArgs, type Node, propertyIdentifier, unwrapParens } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';

export default defineTestingLibraryRule({
	name: 'prefer-query-by-disappearance',
	biomeName: 'preferQueryByDisappearance',
	description: 'Suggest using `queryBy*` queries when waiting for disappearance',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		preferQueryByDisappearance: 'Prefer using queryBy* when waiting for disappearance',
	},
	schema: [],
	defaultOptions: [],
	visit: ['JS_CALL_EXPRESSION'],
	create({ detector, report }) {
		/** Reports `callee`'s query identifier if it's a `getBy*`/`findBy*` query. */
		const reportExpression = (callee: Node | undefined): boolean => {
			const n = unwrapParens(callee);
			if (!n) return false;
			let property: Node | undefined;
			if (MEMBER.has(n)) {
				const member = (n as AnyNode).member as Node | undefined;
				property = STATIC_MEMBER.has(n)
					? member?.kind === 'JS_NAME'
						? member
						: undefined
					: propertyIdentifier(member);
			} else {
				property = propertyIdentifier(n);
			}
			if (!property) return false;
			if (detector.isGetQueryVariant(property) || detector.isFindQueryVariant(property)) {
				report({ node: property, messageId: 'preferQueryByDisappearance' });
				return true;
			}
			return false;
		};

		/** A call (parens stripped) whose callee is a member or has a root identifier. */
		const checkCall = (expr: Node | undefined): boolean => {
			const call = unwrapParens(expr);
			if (!call || !CALL.has(call)) return false;
			const c = unwrapParens((call as AnyNode).callee as Node | undefined);
			if (!c || (!MEMBER.has(c) && !propertyIdentifier(c))) return false;
			return reportExpression(c);
		};

		const isStatementViolation = (statement: Node): boolean => {
			if (RETURN.has(statement)) {
				const arg = unwrapParens((statement as AnyNode).argument as Node | undefined);
				if (!arg || !CALL.has(arg)) return false;
				return reportExpression((arg as AnyNode).callee);
			}
			if (EXPRESSION_STATEMENT.has(statement)) return checkCall((statement as AnyNode).expression);
			return false;
		};

		const checkBody = (fn: Node): boolean => bodyStatements(fn).some(isStatementViolation);

		return (call) => {
			const root = propertyIdentifier(call);
			if (!root || !detector.isAsyncUtil(root, ['waitForElementToBeRemoved'])) return;
			const argument = callArgs(call)[0];
			if (!argument) return;

			checkCall(argument);
			if (ARROW.has(argument)) {
				const body = unwrapParens((argument as AnyNode).body as Node | undefined);
				if (body && BLOCK.has(body)) checkBody(argument);
				else checkCall(body);
			}
			if (FUNCTION_EXPR.has(argument)) checkBody(argument);
		};
	},
});
