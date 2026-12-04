import { CALL, EXPRESSION_STATEMENT, VARIABLE_DECLARATOR } from '../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	deepestIdentifier,
	esParent,
	identName,
	isIdentifier,
	isStringNode,
	memberPropertyName,
	type Node,
	sameNode,
	unwrapParens,
} from '../cst/nav';
import { nodeKinds } from '../runtime/api';
import { defineTestingLibraryRule } from '../runtime/define';
import { ALL_QUERIES_COMBINATIONS, ALL_RETURNING_NODES, EVENT_HANDLER_METHODS } from '../testing-library/constants';
import { resolveToTestingLibraryFn } from '../testing-library/resolve';

/** ESTree `MemberExpression`: member expressions and member assignment targets. */
const ES_MEMBER = nodeKinds(
	'JS_STATIC_MEMBER_EXPRESSION',
	'JS_COMPUTED_MEMBER_EXPRESSION',
	'JS_STATIC_MEMBER_ASSIGNMENT',
	'JS_COMPUTED_MEMBER_ASSIGNMENT',
);
const STATIC = nodeKinds('JS_STATIC_MEMBER_EXPRESSION', 'JS_STATIC_MEMBER_ASSIGNMENT');
const MEMBER_EXPRESSION = nodeKinds('JS_STATIC_MEMBER_EXPRESSION', 'JS_COMPUTED_MEMBER_EXPRESSION');
const RETURNING_NODES: ReadonlySet<string> = new Set(ALL_RETURNING_NODES);
const HANDLER_METHODS: readonly string[] = EVENT_HANDLER_METHODS;

/** ESTree `node.property` when it is an `Identifier` (static name, or computed `a[b]`). */
function identifierProperty(member: Node): Node | undefined {
	const m = (member as AnyNode).member as Node | undefined;
	if (!m) return undefined;
	if (STATIC.has(member)) return m.kind === 'JS_NAME' ? m : undefined;
	return asIdentifier(m);
}

/** Whether `node` is the object of a member expression (ESTree parent check). */
function isMemberObject(node: Node): boolean {
	const parent = esParent(node);
	if (!parent || !ES_MEMBER.has(parent)) return false;
	const object = unwrapParens((parent as AnyNode).object as Node | undefined);
	return sameNode(object, node);
}

/** Upstream selectors `ExpressionStatement MemberExpression` / `VariableDeclarator MemberExpression`. */
function isInStatementOrDeclarator(node: Node): boolean {
	return node.ancestors().some((a) => EXPRESSION_STATEMENT.has(a) || VARIABLE_DECLARATOR.has(a));
}

export default defineTestingLibraryRule({
	name: 'no-node-access',
	biomeName: 'noNodeAccess',
	description: 'Disallow direct Node access',
	notes: [
		'A member access inside both an expression statement and a variable declarator (e.g. in a callback) is reported once; upstream reports it once per matching selector.',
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
		noNodeAccess: 'Avoid direct Node access. Prefer using the methods from Testing Library.',
	},
	schema: [
		{
			type: 'object',
			properties: {
				allowContainerFirstChild: {
					type: 'boolean',
				},
			},
			additionalProperties: false,
		},
	],
	defaultOptions: [
		{
			allowContainerFirstChild: false,
		},
	],
	visit: [
		'JS_CALL_EXPRESSION',
		'JS_STATIC_MEMBER_EXPRESSION',
		'JS_COMPUTED_MEMBER_EXPRESSION',
		'JS_STATIC_MEMBER_ASSIGNMENT',
		'JS_COMPUTED_MEMBER_ASSIGNMENT',
	],
	create({ options, file, report }) {
		const allowContainerFirstChild = options[0]?.allowContainerFirstChild ?? false;
		// This rule skips Aggressive Reporting for modules: some Testing Library
		// package (or the `utils-module`) must be imported.
		const strictImported = file.isTestingLibraryImported(true);

		const checkCall = (call: Node) => {
			const calleeNode = unwrapParens((call as AnyNode).callee as Node | undefined);
			if (!calleeNode || !MEMBER_EXPRESSION.has(calleeNode)) return;
			const method = memberPropertyName(calleeNode);
			if (method === undefined || !HANDLER_METHODS.includes(method)) return;
			const id = deepestIdentifier((calleeNode as AnyNode).object);
			if (!id || !ALL_QUERIES_COMBINATIONS.includes(identName(id))) return;
			if (!resolveToTestingLibraryFn(file, call)) return;
			const property = unwrapParens((calleeNode as AnyNode).member as Node | undefined);
			const target = property && isStringNode(property) ? property : deepestIdentifier(property);
			report({ node: target ?? call, messageId: 'noNodeAccess' });
		};

		const checkMember = (member: Node) => {
			if (!strictImported) return;
			const property = identifierProperty(member);
			if (!property) return;
			const name = identName(property);
			if (!RETURNING_NODES.has(name)) return;
			if (allowContainerFirstChild && name === 'firstChild') return;
			if (isIdentifier((member as AnyNode).object, 'props')) return;
			if (isMemberObject(member)) return;
			if (!isInStatementOrDeclarator(member)) return;
			report({ node: property, messageId: 'noNodeAccess' });
		};

		return (node) => {
			if (CALL.has(node)) checkCall(node);
			else checkMember(node);
		};
	},
});
