import { CALL } from '../cst/kinds';
import { callee, deepestIdentifier, identName } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import {
	addAsyncToFunction,
	closestCallExpression,
	closestFunction,
	isPromiseHandled,
	isWriteReference,
	promiseVariableReferences,
	referenceNodeOf,
	WrapperResolver,
} from '../testing-library/promises';
import { ASYNC_UTIL_TRIGGERS } from '../testing-library/triggers';

export default defineTestingLibraryRule({
	name: 'await-async-utils',
	biomeName: 'awaitAsyncUtils',
	description: 'Enforce promises from async utils to be awaited properly',
	notes: [
		'Wrapper functions and their aliases (`const alias = wrapper`, `const { wrapper: alias } = setup()`, `setup().wrapper`) are resolved through semantic bindings rather than matched by name in traversal order: wrappers declared after their use are recognised, and unrelated functions that happen to share a wrapper’s name are not reported.',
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
		awaitAsyncUtil: 'Promise returned from `{{ name }}` must be handled',
		asyncUtilWrapper: 'Promise returned from {{ name }} wrapper over async util must be handled',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: ['JS_CALL_EXPRESSION'],
	triggers: () => ASYNC_UTIL_TRIGGERS,
	create({ detector, model, root, report }) {
		const wrappers = new WrapperResolver(
			root,
			model,
			(expression, identifier) => CALL.has(expression) && detector.isAsyncUtil(identifier),
		);

		return (call) => {
			const identifier = deepestIdentifier(call);
			if (!identifier) return;
			const isAsyncUtil = detector.isAsyncUtil(identifier);
			if (!isAsyncUtil && !wrappers.isWrapper(callee(call))) return;

			const closest = closestCallExpression(identifier);
			if (!closest) return;
			const references = promiseVariableReferences(model, closest);
			const messageId = isAsyncUtil ? 'awaitAsyncUtil' : 'asyncUtilWrapper';
			const data = { name: identName(identifier) };

			if (references.length === 0) {
				if (isPromiseHandled(identifier)) return;
				report({
					node: identifier,
					messageId,
					data,
					fix: (fixer) => {
						fixer.insertTextBefore(referenceNodeOf(identifier), 'await ');
						return addAsyncToFunction(fixer, closestFunction(call));
					},
				});
				return;
			}

			const unhandled = references.find((reference) => !isPromiseHandled(reference));
			if (!unhandled) return;
			report({
				node: identifier,
				messageId,
				data,
				fix: (fixer) => {
					// a write (`promise = …`) can't be prefixed with `await`
					if (isWriteReference(unhandled)) return false;
					fixer.insertTextBefore(unhandled, 'await ');
					return addAsyncToFunction(fixer, closestFunction(call));
				},
			});
		};
	},
});
