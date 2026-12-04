import { CALL } from '../cst/kinds';
import { type AnyNode, asIdentifier, deepestIdentifier, identName, type Node } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import { TESTING_FRAMEWORK_SETUP_HOOKS } from '../testing-library/constants';
import { isRenderOrWrapperCallee } from '../testing-library/render';

/** Upstream `findClosestBeforeHook`: the closest enclosing `<hook>(…)` call's callee identifier. */
function findClosestBeforeHook(node: Node, hooks: readonly string[]): Node | undefined {
	for (const ancestor of node.ancestors()) {
		if (!CALL.has(ancestor)) continue;
		const id = asIdentifier((ancestor as AnyNode).callee as Node | undefined);
		if (id && hooks.includes(identName(id))) return id;
	}
	return undefined;
}

export default defineTestingLibraryRule({
	name: 'no-render-in-lifecycle',
	biomeName: 'noRenderInLifecycle',
	description: 'Disallow the use of `render` in testing frameworks setup functions',
	recommended: {
		dom: false,
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	notes: [
		"Render wrappers are resolved through the callee's binding instead of upstream's traversal-order name list: hoisted wrappers declared after the hook are detected, and shadowed functions with a wrapper's name are not.",
	],
	messages: {
		noRenderInSetup: 'Forbidden usage of `render` within testing framework `{{ name }}` setup',
	},
	schema: [
		{
			type: 'object',
			properties: {
				allowTestingFrameworkSetupHook: {
					enum: ['beforeEach', 'beforeAll'],
					type: 'string',
				},
			},
			additionalProperties: false,
		},
	],
	defaultOptions: [
		{
			allowTestingFrameworkSetupHook: '',
		},
	],
	visit: ['JS_CALL_EXPRESSION'],
	triggers: () => ['beforeEach', 'beforeAll'],
	create: ({ options, detector, report }) => {
		const allowTestingFrameworkSetupHook = options[0]?.allowTestingFrameworkSetupHook;
		const hooks = TESTING_FRAMEWORK_SETUP_HOOKS.filter((hook) => hook !== allowTestingFrameworkSetupHook);
		return (call) => {
			const id = deepestIdentifier(call);
			if (!id || !isRenderOrWrapperCallee(detector, id)) return;
			const hook = findClosestBeforeHook(call, hooks);
			if (!hook) return;
			report({ node: id, messageId: 'noRenderInSetup', data: { name: identName(hook) } });
		};
	},
});
