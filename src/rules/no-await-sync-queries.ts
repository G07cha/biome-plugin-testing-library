import { CALL } from '../cst/kinds';
import { type AnyNode, deepestIdentifier, identName, unwrapParens } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';

export default defineTestingLibraryRule({
	name: 'no-await-sync-queries',
	biomeName: 'noAwaitSyncQueries',
	description: 'Disallow unnecessary `await` for sync queries',
	recommended: { dom: 'error', angular: 'error', react: 'error', vue: 'error', svelte: 'error', marko: 'error' },
	messages: {
		noAwaitSyncQuery: '`{{ name }}` query is sync so it does not need to be awaited',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: ['JS_AWAIT_EXPRESSION'],
	create:
		({ detector, report }) =>
		(awaitExpression) => {
			const call = unwrapParens((awaitExpression as AnyNode).argument);
			if (!CALL.has(call)) return;
			const id = deepestIdentifier(call);
			if (!id || !detector.isSyncQuery(id)) return;
			report({
				node: id,
				messageId: 'noAwaitSyncQuery',
				data: { name: identName(id) },
				fix: (fixer) => {
					const awaitToken = awaitExpression.token('awaitToken');
					return awaitToken ? fixer.removeToken(awaitToken) : false;
				},
			});
		},
});
