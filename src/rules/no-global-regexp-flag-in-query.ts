import { CALL, MEMBER, OBJECT_EXPR, PROPERTY_MEMBER, REGEX_LITERAL_EXPR } from '../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	callArgs,
	deepestIdentifier,
	esParent,
	exprOf,
	identName,
	type Node,
	unwrapParens,
} from '../cst/nav';
import type { Fixer } from '../fix/fixer';
import { nodeKinds } from '../runtime/api';
import { defineTestingLibraryRule } from '../runtime/define';
import { bindingOf, initializerOf } from '../semantic/origin';

/** ESTree `Literal`. */
const LITERAL = nodeKinds(
	'JS_STRING_LITERAL_EXPRESSION',
	'JS_NUMBER_LITERAL_EXPRESSION',
	'JS_BIGINT_LITERAL_EXPRESSION',
	'JS_BOOLEAN_LITERAL_EXPRESSION',
	'JS_NULL_LITERAL_EXPRESSION',
	'JS_REGEX_LITERAL_EXPRESSION',
);

function isGlobalRegex(node: Node | undefined): node is Node {
	if (!node || !REGEX_LITERAL_EXPR.has(node)) return false;
	const raw = node.text;
	return raw.slice(raw.lastIndexOf('/') + 1).includes('g');
}

function removeGlobalFlag(fixer: Fixer, literal: Node): Fixer {
	const raw = literal.text;
	const splitter = raw.lastIndexOf('/');
	return fixer.replaceText(literal, `${raw.slice(0, splitter)}/${raw.slice(splitter + 1).replace('g', '')}`);
}

/** Upstream `getArguments`: the arguments of the call whose callee (or callee property) is `id`. */
function queryArguments(id: Node): Node[] {
	const parent = esParent(exprOf(id));
	if (!parent) return [];
	if (CALL.has(parent)) return callArgs(parent);
	if (MEMBER.has(parent)) {
		const grandParent = esParent(parent);
		if (grandParent && CALL.has(grandParent)) return callArgs(grandParent);
	}
	return [];
}

/** First `name: <literal>` property of an object expression. */
function namePropertyValue(object: Node): Node | undefined {
	for (const member of (object as AnyNode).members as readonly Node[]) {
		if (!PROPERTY_MEMBER.has(member)) continue;
		const key = (member as AnyNode).name as Node | undefined;
		if (key?.kind !== 'JS_LITERAL_MEMBER_NAME' || key.token('value')?.kind !== 'IDENT') continue;
		if (identName(key) !== 'name') continue;
		const value = unwrapParens((member as AnyNode).value as Node | undefined);
		if (value && LITERAL.has(value)) return value;
	}
	return undefined;
}

export default defineTestingLibraryRule({
	name: 'no-global-regexp-flag-in-query',
	biomeName: 'noGlobalRegexpFlagInQuery',
	description: 'Disallow the use of the global RegExp flag (/g) in queries',
	notes: [
		'A query argument that is a variable is resolved through its semantic binding: a variable shadowing a global regex is not reported, and a regex variable declared after its use (e.g. at module level, used inside a function) is reported. Upstream matched variables by name, in source order.',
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
		noGlobalRegExpFlagInQuery: 'Avoid using the global RegExp flag (/g) in queries',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: ['JS_CALL_EXPRESSION'],
	create: ({ detector, model, report }) => {
		const reportLiteral = (literal: Node | undefined): boolean => {
			if (!isGlobalRegex(literal)) return false;
			report({
				node: literal,
				messageId: 'noGlobalRegExpFlagInQuery',
				fix: (fixer) => removeGlobalFlag(fixer, literal),
			});
			return true;
		};

		return (call) => {
			const id = deepestIdentifier(call);
			if (!id || !detector.isQuery(id)) return;
			const [firstArg, secondArg] = queryArguments(id);
			if (reportLiteral(firstArg)) return;

			// A variable initialised with a global regex (upstream issue #592), resolved
			// through its binding rather than by name.
			const argId = asIdentifier(firstArg);
			if (argId && firstArg) {
				const binding = bindingOf(model, argId);
				const init = binding ? initializerOf(binding) : undefined;
				if (isGlobalRegex(init)) {
					report({
						node: firstArg,
						messageId: 'noGlobalRegExpFlagInQuery',
						fix: (fixer) => removeGlobalFlag(fixer, init),
					});
				}
			}

			if (secondArg && OBJECT_EXPR.has(secondArg)) reportLiteral(namePropertyValue(secondArg));
		};
	},
});
