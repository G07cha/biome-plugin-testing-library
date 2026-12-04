import { MEMBER } from '../cst/kinds';
import { esParent, identName } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import { findClosestCall, IDENTIFIER_VISIT_KINDS, isEsIdentifier } from '../testing-library/expect';
import { QUERY_TRIGGERS } from '../testing-library/triggers';

export default defineTestingLibraryRule({
	name: 'prefer-presence-queries',
	biomeName: 'preferPresenceQueries',
	description: 'Ensure appropriate `get*`/`query*` queries are used with their respective matchers',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		wrongPresenceQuery: 'Use `getBy*` queries rather than `queryBy*` for checking element is present',
		wrongAbsenceQuery: 'Use `queryBy*` queries rather than `getBy*` for checking element is NOT present',
	},
	fixable: true,
	schema: [
		{
			type: 'object',
			additionalProperties: false,
			properties: {
				presence: {
					type: 'boolean',
				},
				absence: {
					type: 'boolean',
				},
			},
		},
	],
	defaultOptions: [
		{
			presence: true,
			absence: true,
		},
	] as readonly [{ presence?: boolean; absence?: boolean }],
	visit: IDENTIFIER_VISIT_KINDS,
	triggers: () => QUERY_TRIGGERS,
	create: ({ options, detector, report }) => {
		// both default to `true` (merged defaults)
		const { presence, absence } = options[0] as { presence: boolean; absence: boolean };
		return (node) => {
			if (!isEsIdentifier(node) || !detector.isSyncQuery(node)) return;
			const expectCall = findClosestCall(node, 'expect');
			if (!expectCall) return;
			const expectStatement = esParent(expectCall);
			if (!expectStatement || !MEMBER.has(expectStatement)) return;
			const withinCall = findClosestCall(node, 'within');

			const isPresenceQuery = detector.isGetQueryVariant(node);
			const isPresenceAssert = detector.isPresenceAssert(expectStatement);
			const isAbsenceAssert = detector.isAbsenceAssert(expectStatement);
			if (!isPresenceAssert && !isAbsenceAssert) return;

			const name = identName(node);
			if (presence && (withinCall || isPresenceAssert) && !isPresenceQuery) {
				report({
					node,
					messageId: 'wrongPresenceQuery',
					fix: (fixer) => fixer.replaceText(node, name.replace(/^query/, 'get')),
				});
			} else if (!withinCall && absence && isAbsenceAssert && isPresenceQuery) {
				report({
					node,
					messageId: 'wrongAbsenceQuery',
					fix: (fixer) => fixer.replaceText(node, name.replace(/^get/, 'query')),
				});
			}
		};
	},
});
