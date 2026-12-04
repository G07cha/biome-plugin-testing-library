import {
	ASSIGNMENT_EXPR,
	AWAIT,
	BLOCK,
	CALL,
	EXPRESSION_STATEMENT,
	MEMBER,
	RETURN,
	VARIABLE_DECLARATOR,
	VARIABLE_STATEMENT,
} from '../cst/kinds';
import {
	type AnyNode,
	deepestIdentifier,
	esParent,
	exprOf,
	identName,
	type Node,
	propertyIdentifier,
	unwrapParens,
} from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import { bindingOf, origin } from '../semantic/origin';
import { isTestingLibraryModule } from '../testing-library/constants';
import type { Detector } from '../testing-library/detector';

/** Upstream `getCallExpressionFromNode` (ESTree has no parentheses). */
function callFromNode(input: Node | undefined): Node | undefined {
	const node = unwrapParens(input);
	if (!node) return undefined;
	if (CALL.has(node)) return node;
	if (AWAIT.has(node)) return callFromNode((node as AnyNode).argument);
	if (ASSIGNMENT_EXPR.has(node)) return callFromNode((node as AnyNode).right);
	return undefined;
}

/** Upstream `getStatementCallExpression`. */
function statementCall(statement: Node): Node | undefined {
	if (EXPRESSION_STATEMENT.has(statement)) return callFromNode((statement as AnyNode).expression);
	if (RETURN.has(statement)) return callFromNode((statement as AnyNode).argument);
	if (VARIABLE_STATEMENT.has(statement)) {
		// a declaration has at least one declarator
		const first = ((statement as AnyNode).declaration.declarators as readonly Node[])[0] as AnyNode;
		return callFromNode(first.initializer?.expression);
	}
	return undefined;
}

/** Upstream `getStatementIdentifier`. */
function statementIdentifier(statement: Node): Node | undefined {
	const call = statementCall(statement);
	if (call) return deepestIdentifier(call);
	if (EXPRESSION_STATEMENT.has(statement)) {
		const expression = unwrapParens((statement as AnyNode).expression as Node | undefined);
		if (expression && AWAIT.has(expression)) return propertyIdentifier((expression as AnyNode).argument);
		return undefined;
	}
	if (RETURN.has(statement)) {
		const argument = (statement as AnyNode).argument as Node | undefined;
		return argument ? propertyIdentifier(argument) : undefined;
	}
	return undefined;
}

/**
 * Whether `ident` is bound to a user-event instance:
 * `const user = userEvent.setup()` (or `setup()`) where the chain root is a
 * value imported from a Testing Library module. Resolved through bindings
 * rather than upstream's names collected in traversal order.
 */
function isUserEventInstance(detector: Detector, ident: Node | undefined): boolean {
	if (ident?.kind !== 'JS_REFERENCE_IDENTIFIER') return false;
	const binding = bindingOf(detector.file.model, ident);
	const declarator = binding?.syntax().parent;
	if (!declarator || !VARIABLE_DECLARATOR.has(declarator)) return false;
	const init = unwrapParens((declarator as AnyNode).initializer?.expression as Node | undefined);
	if (!init || !CALL.has(init)) return false;
	const deepest = deepestIdentifier(init);
	if (!deepest || identName(deepest) !== 'setup') return false;
	const root = propertyIdentifier(init);
	const o = origin(detector.file.model, root);
	if (!o || o === 'local' || o.typeOnly) return false;
	if (o.kind !== 'named' && o.kind !== 'default' && o.kind !== 'requireProperty') return false;
	return isTestingLibraryModule(o.source, detector.file.customModuleSetting);
}

/** Upstream `hasUserEventInstanceName`: `user.click(…)` with `user` a user-event instance. */
function hasUserEventInstanceName(detector: Detector, identifier: Node): boolean {
	const parent = esParent(exprOf(identifier));
	if (!parent || !MEMBER.has(parent)) return false;
	return isUserEventInstance(detector, propertyIdentifier(parent));
}

/** Upstream `isEmptyFunction` for a block body (directives are statements in ESTree). */
function isEmptyBody(body: Node): boolean {
	const directives = (body as AnyNode).directives as readonly Node[];
	const statements = (body as AnyNode).statements as readonly Node[];
	return statements.length === 0 && directives.length === 0;
}

export default defineTestingLibraryRule({
	name: 'no-unnecessary-act',
	biomeName: 'noUnnecessaryAct',
	description: 'Disallow wrapping Testing Library utils or empty callbacks in `act`',
	notes: [
		"User-event instances (`const user = userEvent.setup()`) are resolved through semantic bindings: instances declared after the `act` call are recognised and shadowed bindings named like an instance don't match.",
		'`act` is resolved through its import binding, so a renamed import (`import { act as actHook } from …`) is checked too; upstream matches the name `act` only.',
	],
	recommended: {
		dom: false,
		angular: false,
		react: 'error',
		vue: false,
		svelte: false,
		marko: 'error',
	},
	messages: {
		noUnnecessaryActTestingLibraryUtil: 'Avoid wrapping Testing Library util calls in `act`',
		noUnnecessaryActEmptyFunction: 'Avoid wrapping empty function in `act`',
	},
	schema: [
		{
			type: 'object',
			properties: {
				isStrict: {
					type: 'boolean',
				},
			},
			additionalProperties: false,
		},
	],
	defaultOptions: [
		{
			isStrict: true,
		},
	],
	visit: ['JS_ARROW_FUNCTION_EXPRESSION', 'JS_FUNCTION_EXPRESSION'],
	create({ detector, options, report }) {
		const { isStrict } = options[0] as { isStrict: boolean };

		const isTestingLibraryStatementIdentifier = (identifier: Node) =>
			detector.isTestingLibraryUtil(identifier) || hasUserEventInstanceName(detector, identifier);

		const hasTestingLibraryCall = (statements: readonly Node[]) =>
			statements.some((s) => {
				const id = statementIdentifier(s);
				return !!id && isTestingLibraryStatementIdentifier(id);
			});

		const hasSomeNonTestingLibraryCall = (statements: readonly Node[]) =>
			statements.some((s) => {
				const id = statementIdentifier(s);
				return !!id && !isTestingLibraryStatementIdentifier(id);
			});

		return (fn) => {
			const call = esParent(fn);
			if (!call || !CALL.has(call)) return;
			const body = (fn as AnyNode).body as Node;

			if (BLOCK.has(body)) {
				// `act(() => { … })` / `act(function () { … })`
				const identifierNode = deepestIdentifier(call);
				if (!identifierNode || !detector.isActUtil(identifierNode)) return;
				if (isEmptyBody(body)) {
					report({ node: identifierNode, messageId: 'noUnnecessaryActEmptyFunction' });
					return;
				}
				const statements = (body as AnyNode).statements as readonly Node[];
				const shouldBeReported = isStrict
					? hasTestingLibraryCall(statements)
					: !hasSomeNonTestingLibraryCall(statements);
				if (shouldBeReported) {
					report({ node: identifierNode, messageId: 'noUnnecessaryActTestingLibraryUtil' });
				}
				return;
			}

			// `act(() => util())` (only arrow functions have an expression body)
			const inner = unwrapParens(body);
			if (!inner || !CALL.has(inner)) return;
			const nodeIdentifier = deepestIdentifier(inner);
			if (!nodeIdentifier) return;
			const identifierNode = deepestIdentifier(call);
			if (!identifierNode || !detector.isActUtil(identifierNode)) return;
			if (!detector.isTestingLibraryUtil(nodeIdentifier)) return;
			report({ node: identifierNode, messageId: 'noUnnecessaryActTestingLibraryUtil' });
		};
	},
});
