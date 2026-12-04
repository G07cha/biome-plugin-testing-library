import { AWAIT, CALL, EXPRESSION_STATEMENT, MEMBER, VARIABLE_DECLARATOR } from '../cst/kinds';
import { asIdentifier, esParent, identName, memberProperty, type Node } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import { ABSENCE_MATCHERS, PRESENCE_MATCHERS } from '../testing-library/constants';
import { findClosestCall, hasCallAncestor, IDENTIFIER_VISIT_KINDS, isEsIdentifier } from '../testing-library/expect';
import { QUERY_TRIGGERS } from '../testing-library/triggers';

type Options = readonly [{ assertion?: string; includeFindQueries?: boolean }];

/** ESTree parent chain of `node`: `[parent, grandparent, …]` up to `depth` levels. */
function parents(node: Node, depth: number): (Node | undefined)[] {
	const out: (Node | undefined)[] = [];
	let current: Node | undefined = node;
	for (let i = 0; i < depth; i++) {
		current = current && esParent(current);
		out.push(current);
	}
	return out;
}

const has = (set: { has(n: Node): boolean }, n: Node | undefined) => !!n && set.has(n);

/** Upstream `isAtTopLevel`: `<node>(…);` or `await <node>(…);`. */
function isAtTopLevel(node: Node): boolean {
	const [, p2, p3] = parents(node, 3);
	return has(EXPRESSION_STATEMENT, p2) || (has(AWAIT, p2) && has(EXPRESSION_STATEMENT, p3));
}

/** Upstream `isVariableDeclaration`: `const el = [await] [screen.]findBy…(…)`. */
function isVariableDeclaration(id: Node): boolean {
	const [p1, p2, p3, p4] = parents(id, 4);
	if (has(CALL, p1)) {
		return (has(AWAIT, p2) && has(VARIABLE_DECLARATOR, p3)) || has(VARIABLE_DECLARATOR, p2);
	}
	if (has(MEMBER, p1) && has(CALL, p2)) {
		return (has(AWAIT, p3) && has(VARIABLE_DECLARATOR, p4)) || has(VARIABLE_DECLARATOR, p3);
	}
	return false;
}

/** The member expression around the query identifier (`screen.getBy…`), else the identifier. */
function queryNode(id: Node): Node {
	const parent = esParent(id);
	return parent && MEMBER.has(parent) ? parent : id;
}

export default defineTestingLibraryRule({
	name: 'prefer-explicit-assert',
	biomeName: 'preferExplicitAssert',
	description: 'Suggest using explicit assertions rather than standalone queries',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	notes: [
		'Optional chaining is reported like plain member access (stand-alone `screen?.getByText(…);`); upstream skips it because ESTree wraps optional chains in a `ChainExpression`.',
	],
	messages: {
		preferExplicitAssert: 'Wrap stand-alone `{{queryType}}` query with `expect` function for better explicit assertion',
		preferExplicitAssertAssertion: '`getBy*` queries must be asserted with `{{assertion}}`',
	},
	schema: [
		{
			type: 'object',
			additionalProperties: false,
			properties: {
				assertion: {
					type: 'string',
					enum: ['toBeOnTheScreen', 'toBeInTheDocument', 'toBeTruthy', 'toBeDefined'],
				},
				includeFindQueries: {
					type: 'boolean',
				},
			},
		},
	],
	defaultOptions: [
		{
			includeFindQueries: true,
		},
	] as Options,
	visit: IDENTIFIER_VISIT_KINDS,
	triggers: () => QUERY_TRIGGERS,
	create: ({ options, detector, report }) => {
		const { assertion, includeFindQueries } = options[0];
		return (id) => {
			if (!isEsIdentifier(id)) return;
			const isFind = detector.isFindQueryVariant(id);
			const isGet = !isFind && detector.isGetQueryVariant(id);
			if (!isFind && !isGet) return;
			if (isFind && !includeFindQueries) return;
			if (!hasCallAncestor(id)) return;
			const node = queryNode(id);

			if (isFind) {
				if (isVariableDeclaration(id) || !isAtTopLevel(node)) return;
				report({ node: id, messageId: 'preferExplicitAssert', data: { queryType: 'findBy*' } });
				return;
			}

			if (isAtTopLevel(node)) {
				report({ node: id, messageId: 'preferExplicitAssert', data: { queryType: 'getBy*' } });
			}
			if (!assertion) return;
			const expectCall = findClosestCall(node, 'expect');
			if (!expectCall) return;
			const expectStatement = esParent(expectCall);
			if (!expectStatement || !MEMBER.has(expectStatement)) return;
			const property = asIdentifier(memberProperty(expectStatement));
			if (!property) return;
			let matcher = identName(property);
			let isNegated = false;
			if (matcher === 'not') {
				const parent = esParent(expectStatement);
				const next = parent && MEMBER.has(parent) ? asIdentifier(memberProperty(parent)) : undefined;
				if (next) {
					isNegated = true;
					matcher = identName(next);
				}
			}
			const shouldEnforce = isNegated
				? (ABSENCE_MATCHERS as readonly string[]).includes(matcher)
				: (PRESENCE_MATCHERS as readonly string[]).includes(matcher);
			if (shouldEnforce && matcher !== assertion) {
				report({ node: property, messageId: 'preferExplicitAssertAssertion', data: { assertion } });
			}
		};
	},
});
