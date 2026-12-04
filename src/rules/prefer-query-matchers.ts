import { MEMBER } from '../cst/kinds';
import { esParent } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import { findClosestCall, IDENTIFIER_VISIT_KINDS, isEsIdentifier } from '../testing-library/expect';
import { QUERY_TRIGGERS } from '../testing-library/triggers';

type Options = readonly [{ validEntries: readonly { query: 'get' | 'query'; matcher: string }[] }];

export default defineTestingLibraryRule({
	name: 'prefer-query-matchers',
	biomeName: 'preferQueryMatchers',
	description: 'Ensure the configured `get*`/`query*` query is used with the corresponding matchers',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	messages: {
		wrongQueryForMatcher: 'Use `{{ query }}By*` queries for {{ matcher }}',
	},
	schema: [
		{
			type: 'object',
			additionalProperties: false,
			properties: {
				validEntries: {
					type: 'array',
					items: {
						type: 'object',
						properties: {
							query: {
								type: 'string',
								enum: ['get', 'query'],
							},
							matcher: {
								type: 'string',
							},
						},
						additionalProperties: false,
					},
				},
			},
		},
	],
	defaultOptions: [
		{
			validEntries: [],
		},
	] as Options,
	visit: IDENTIFIER_VISIT_KINDS,
	triggers: () => QUERY_TRIGGERS,
	create: ({ options, detector, report }) => {
		const { validEntries } = options[0];
		if (validEntries.length === 0) return undefined;
		return (node) => {
			if (!isEsIdentifier(node) || !detector.isSyncQuery(node)) return;
			const expectCall = findClosestCall(node, 'expect');
			if (!expectCall) return;
			const expectStatement = esParent(expectCall);
			if (!expectStatement || !MEMBER.has(expectStatement)) return;
			const actualQuery = detector.isGetQueryVariant(node) ? 'get' : 'query';
			for (const { query, matcher } of validEntries) {
				if (!detector.isMatchingAssert(expectStatement, matcher)) continue;
				if (query !== actualQuery) {
					report({ node, messageId: 'wrongQueryForMatcher', data: { query, matcher } });
				}
			}
		};
	},
});
