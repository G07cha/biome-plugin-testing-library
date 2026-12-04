import { CALL, MEMBER } from '../cst/kinds';
import { asIdentifier, callee, deepestIdentifier, esParent, identName, memberObject } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import {
	addAsyncToFunction,
	closestCallExpression,
	closestFunction,
	isPromiseHandled,
	isWriteReference,
	promiseVariableReferences,
	WrapperResolver,
} from '../testing-library/promises';
import { FIND_QUERY_TRIGGERS } from '../testing-library/triggers';

export default defineTestingLibraryRule({
	name: 'await-async-queries',
	biomeName: 'awaitAsyncQueries',
	description: 'Enforce promises from async queries to be handled',
	notes: [
		'Wrapper functions are resolved through semantic bindings (declarations, aliases, object properties and destructuring) rather than matched by name in traversal order: wrappers declared after their use are recognised, and unrelated functions that happen to share a wrapper’s name are not reported.',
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
		awaitAsyncQuery: 'promise returned from `{{ name }}` query must be handled',
		asyncQueryWrapper: 'promise returned from `{{ name }}` wrapper over async query must be handled',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: ['JS_CALL_EXPRESSION'],
	triggers: () => FIND_QUERY_TRIGGERS,
	create({ detector, model, root, report }) {
		const wrappers = new WrapperResolver(
			root,
			model,
			(expression, identifier) => CALL.has(expression) && detector.isAsyncQuery(identifier),
		);

		return (call) => {
			const identifier = deepestIdentifier(call);
			if (!identifier) return;
			const name = identName(identifier);

			if (detector.isAsyncQuery(identifier)) {
				const closest = closestCallExpression(identifier);
				if (!closest) return;
				const references = promiseVariableReferences(model, closest);

				// direct usage: `const element = await findByRole('button')`
				if (references.length === 0) {
					if (isPromiseHandled(identifier)) return;
					report({
						node: identifier,
						messageId: 'awaitAsyncQuery',
						data: { name },
						fix: (fixer) => {
							const parent = esParent(identifier);
							if (parent && MEMBER.has(parent) && asIdentifier(memberObject(parent))) {
								return fixer.insertTextBefore(parent, 'await ');
							}
							return fixer.insertTextBefore(identifier, 'await ');
						},
					});
					return;
				}

				// promise kept in a variable: `const promise = findByRole('button'); await promise`
				if (references.every((reference) => isPromiseHandled(reference))) return;
				report({
					node: identifier,
					messageId: 'awaitAsyncQuery',
					data: { name },
					fix: (fixer) => {
						// a write (`promise = …`) can't be prefixed with `await`
						if (references.some(isWriteReference)) return false;
						for (const reference of references) fixer.insertTextBefore(reference, 'await ');
						return fixer;
					},
				});
				return;
			}

			if (!wrappers.isWrapper(callee(call)) || isPromiseHandled(identifier)) return;
			report({
				node: identifier,
				messageId: 'asyncQueryWrapper',
				data: { name },
				fix: (fixer) => {
					const fn = closestFunction(call);
					if (!fn) return false;
					const parent = esParent(identifier);
					fixer.insertTextBefore(parent && MEMBER.has(parent) ? parent : identifier, 'await ');
					return addAsyncToFunction(fixer, fn);
				},
			});
		};
	},
});
