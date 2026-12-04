import { BINDING_IDENT, CALL, VARIABLE_DECLARATOR } from '../cst/kinds';
import {
	type AnyNode,
	deepestIdentifier,
	esParent,
	exprOf,
	identName,
	type Node,
	propertyIdentifier,
	referenceNode,
} from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import { bindingOf } from '../semantic/origin';
import type { DEBUG_UTILS } from '../testing-library/constants';
import type { Detector } from '../testing-library/detector';
import { renderResultPath } from '../testing-library/render';

type DebugUtilName = (typeof DEBUG_UTILS)[number];

/**
 * The declarator declaring the binding of `ident`, climbing through
 * destructuring patterns (ESTree `def.node` of a variable definition).
 */
function declaratorOf(detector: Detector, ident: Node): Node | undefined {
	const binding = bindingOf(detector.file.model, ident);
	if (!binding) return undefined;
	let current = (binding.syntax() as Node).parent;
	while (current) {
		if (VARIABLE_DECLARATOR.has(current)) return current;
		if (!current.kind.includes('BINDING_PATTERN')) return undefined;
		current = current.parent;
	}
	return undefined;
}

/**
 * Upstream `builtInConsoleNodes`: the callee is a variable declared by a
 * declarator whose initializer chain ends in `console` (`const { debug } = console`).
 * `callId`'s ESTree parent is a call, so it is a reference identifier.
 */
function isVariableFromBuiltInConsole(detector: Detector, callId: Node): boolean {
	const declarator = declaratorOf(detector, callId);
	const init = (declarator as AnyNode)?.initializer?.expression as Node | undefined;
	const initId = init ? deepestIdentifier(init) : undefined;
	return !!initId && identName(initId) === 'console';
}
export default defineTestingLibraryRule({
	name: 'no-debugging-utils',
	biomeName: 'noDebuggingUtils',
	description: 'Disallow the use of debugging utilities like `debug`',
	notes: [
		"Render results, destructured debug utilities and `console`-derived variables are resolved through semantic bindings instead of names collected in traversal order: render wrappers declared after their use are recognised, shadowed bindings and same-named variables in other scopes don't match, and `x.debug()` is not reported just because a `debug` was destructured from a render result elsewhere.",
	],
	recommended: {
		dom: false,
		angular: 'warn',
		react: 'warn',
		vue: 'warn',
		svelte: 'warn',
		marko: 'warn',
	},
	messages: {
		noDebug: 'Unexpected debug statement',
	},
	schema: [
		{
			type: 'object',
			properties: {
				utilsToCheckFor: {
					type: 'object',
					properties: {
						prettyFormat: {
							type: 'boolean',
						},
						logDOM: {
							type: 'boolean',
						},
						logRoles: {
							type: 'boolean',
						},
						prettyDOM: {
							type: 'boolean',
						},
						logTestingPlaygroundURL: {
							type: 'boolean',
						},
						debug: {
							type: 'boolean',
						},
					},
					additionalProperties: false,
				},
			},
			additionalProperties: false,
		},
	],
	defaultOptions: [
		{
			utilsToCheckFor: {
				debug: true,
				logTestingPlaygroundURL: true,
				prettyDOM: true,
				logRoles: true,
				logDOM: true,
				prettyFormat: true,
			},
		},
	],
	visit: ['JS_CALL_EXPRESSION'],
	triggers: ({ options }) =>
		Object.entries((options[0] as { utilsToCheckFor?: Record<string, boolean> }).utilsToCheckFor ?? {})
			.filter(([, on]) => on)
			.map(([name]) => name),
	create({ detector, options, report }) {
		const { utilsToCheckFor = {} } = options[0] as { utilsToCheckFor?: Partial<Record<DebugUtilName, boolean>> };
		const utilsToReport = Object.entries(utilsToCheckFor)
			.filter(([, shouldCheckFor]) => shouldCheckFor)
			.map(([name]) => name as DebugUtilName);

		return (call) => {
			const callId = deepestIdentifier(call);
			if (!callId) return;
			const referenceIdentifier = propertyIdentifier(referenceNode(call));
			if (!referenceIdentifier) return;
			const name = identName(callId);

			const isDebugUtil = detector.isDebugUtil(callId, utilsToReport);

			// const { debug } = render(); debug()
			let isDeclaredDebugVariable = false;
			if (!isDebugUtil && callId.kind === 'JS_REFERENCE_IDENTIFIER') {
				const path = renderResultPath(detector, callId);
				isDeclaredDebugVariable = !!path && path.length === 1 && utilsToReport.includes(path[0] as DebugUtilName);
			}

			// const utils = render(); utils.debug()
			let isChainedReferenceDebug = false;
			if (!isDebugUtil && !isDeclaredDebugVariable && utilsToReport.includes(name as DebugUtilName)) {
				// the chain root of an expression is a reference identifier
				const binding = bindingOf(detector.file.model, referenceIdentifier);
				isChainedReferenceDebug =
					!!binding &&
					BINDING_IDENT.has(binding.syntax() as Node) &&
					renderResultPath(detector, referenceIdentifier)?.length === 0;
			}

			if (!(isDebugUtil || isDeclaredDebugVariable || isChainedReferenceDebug)) return;
			// console-derived variables (`const { debug } = console`) called directly are fine
			const parent = esParent(exprOf(callId));
			if (parent && CALL.has(parent) && isVariableFromBuiltInConsole(detector, callId)) return;
			report({ node: callId, messageId: 'noDebug' });
		};
	},
});
