import { MEMBER } from '../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	identName,
	memberObject,
	memberProperty,
	type Node,
	unwrapParens,
} from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import { renderResultPath } from '../testing-library/render';

export default defineTestingLibraryRule({
	name: 'no-container',
	biomeName: 'noContainer',
	description: 'Disallow the use of `container` methods',
	recommended: {
		dom: false,
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	notes: [
		'Render results and destructured `container`s are resolved through bindings: every render result in the file is tracked (upstream only remembers the last one), shadowed `container` names are ignored, renamed nested destructuring (`{ container: { querySelector: qs } }`) and defaults (`{ container = x }`) are followed, and render wrappers may be declared after their use. As upstream, a TS wrapper (`!`, `as`, `satisfies`) in the callee chain stops the walk (`container!.querySelector(…)` is not reported).',
	],
	messages: {
		noContainer: 'Avoid using container methods. Prefer using the methods from Testing Library, such as "getByRole()"',
	},
	schema: [],
	defaultOptions: [],
	visit: ['JS_CALL_EXPRESSION'],
	create: ({ detector, report }) => {
		/**
		 * Upstream `showErrorIfChainedContainerMethod`: walks the callee's member
		 * chain down to its root identifier, which is either a destructured
		 * `container` (report the member) or a render result (report `.container`).
		 * Parentheses are skipped (ESTree has none) but TS wrappers end the chain,
		 * since upstream only recurses through `MemberExpression` objects.
		 */
		const checkMemberChain = (callee: Node) => {
			let member: Node | undefined = callee;
			while (member && MEMBER.has(member)) {
				const object: Node | undefined = memberObject(member);
				const objectId = asIdentifier(object);
				if (objectId) {
					const path = renderResultPath(detector, objectId);
					if (!path) return;
					if (path.length === 1 && path[0] === 'container') {
						report({ node: member, messageId: 'noContainer' });
						return;
					}
					// ESTree `Identifier` property: a static name or a computed `[container]`
					const propertyId = asIdentifier(memberProperty(member));
					if (path.length === 0 && propertyId && identName(propertyId) === 'container') {
						report({ node: propertyId, messageId: 'noContainer' });
					}
					return;
				}
				member = object;
			}
		};

		return (call) => {
			const callee = unwrapParens((call as AnyNode).callee as Node);
			if (MEMBER.has(callee)) {
				checkMemberChain(callee);
				return;
			}
			const id = asIdentifier(callee);
			if (!id) return;
			// `const { container: { querySelector } } = render(); querySelector()`
			const path = renderResultPath(detector, id);
			if (path && path.length === 2 && path[0] === 'container') report({ node: call, messageId: 'noContainer' });
		};
	},
});
