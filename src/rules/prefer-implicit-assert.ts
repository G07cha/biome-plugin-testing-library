import { AWAIT, CALL, MEMBER } from '../cst/kinds';
import { asIdentifier, esParent, memberObject, memberProperty, type Node } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import type { Detector } from '../testing-library/detector';
import { IDENTIFIER_VISIT_KINDS, isCallTo, isEsIdentifier } from '../testing-library/expect';
import { QUERY_TRIGGERS } from '../testing-library/triggers';

/** `screen.getBy*` → the member expression, else the identifier itself (upstream `isCalledUsingSomeObject`). */
function queryNode(id: Node): Node {
	const parent = esParent(id);
	if (parent && MEMBER.has(parent) && asIdentifier(memberObject(parent))) return parent;
	return id;
}

/**
 * Whether `node` is the query in `expect(<node>(…)).<presence matcher>` (or
 * `expect(await <node>(…)).…` for find queries).
 */
function isPresenceAssertedInExpect(node: Node, isAsync: boolean, detector: Detector): boolean {
	const call = esParent(node);
	if (!call || !CALL.has(call)) return false;
	let expectArg: Node = call;
	if (isAsync) {
		const awaitExpr = esParent(call);
		if (!awaitExpr || !AWAIT.has(awaitExpr)) return false;
		expectArg = awaitExpr;
	}
	const expectCall = esParent(expectArg);
	if (!expectCall || !isCallTo(expectCall, 'expect')) return false;
	const assert = esParent(expectCall);
	if (!assert || !MEMBER.has(assert) || !asIdentifier(memberProperty(assert))) return false;
	return detector.isPresenceAssert(assert);
}

export default defineTestingLibraryRule({
	name: 'prefer-implicit-assert',
	biomeName: 'preferImplicitAssert',
	description: 'Suggest using implicit assertions for getBy* & findBy* queries',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	notes: [
		'Optional chaining is reported like plain member access (`expect(screen?.getByText(…)).toBeInTheDocument()`); upstream skips it because ESTree wraps optional chains in a `ChainExpression`.',
	],
	messages: {
		preferImplicitAssert:
			"Don't wrap `{{queryType}}` query with `expect` & presence matchers like `toBeInTheDocument` or `not.toBeNull` as `{{queryType}}` queries fail implicitly when element is not found",
	},
	schema: [],
	defaultOptions: [],
	visit: IDENTIFIER_VISIT_KINDS,
	triggers: () => QUERY_TRIGGERS,
	create:
		({ detector, report }) =>
		(id) => {
			if (!isEsIdentifier(id)) return;
			const isFind = detector.isFindQueryVariant(id);
			if (!isFind && !detector.isGetQueryVariant(id)) return;
			const node = queryNode(id);
			if (!isPresenceAssertedInExpect(node, isFind, detector)) return;
			report({ node, messageId: 'preferImplicitAssert', data: { queryType: isFind ? 'findBy*' : 'getBy*' } });
		},
});
