import {
	BINDING_IDENT,
	LITERAL_MEMBER_NAME,
	MEMBER,
	OBJECT_BINDING_PATTERN,
	OBJECT_BINDING_PROPERTY,
	OBJECT_BINDING_SHORTHAND,
	VARIABLE_DECLARATOR,
} from '../cst/kinds';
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
import { isRenderResultDeclarator, renderResultPath } from '../testing-library/render';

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
		'Render results and destructured `container`s are resolved through bindings: every render result in the file is tracked (upstream only remembers the last one), renamed nested destructuring (`{ container: { querySelector: qs } }`) and defaults (`{ container = x }`) are followed, and render wrappers may be declared after their use. As upstream, a TS wrapper (`!`, `as`, `satisfies`) in the callee chain stops the walk (`container!.querySelector(…)` is not reported).',
		'As upstream, the names of earlier render result declarators (the last `const { container: name } = render()` and `const name = render()`, every `const { container: { key } } = render()`) also match other bindings of those names, such as a `container` returned by a helper or a same-named callback parameter: those are reported too.',
	],
	messages: {
		noContainer: 'Avoid using container methods. Prefer using the methods from Testing Library, such as "getByRole()"',
	},
	schema: [],
	defaultOptions: [],
	visit: ['JS_VARIABLE_DECLARATOR', 'JS_CALL_EXPRESSION'],
	triggers: () => ['container'],
	create: ({ detector, report }) => {
		/**
		 * Upstream tracks render results by *name*, in traversal order: the last
		 * `const { container: name } = render()` (`containerName`), the last
		 * `const name = render()` (`renderResultVarName`) and every key of
		 * `const { container: { key } } = render()`. Bindings that don't resolve
		 * to a render still match those names, as upstream: helpers returning
		 * `render().container` and same-named callback parameters are reported.
		 */
		let containerName: string | undefined;
		let resultName: string | undefined;
		const containerProps = new Set<string>();
		const trackDeclarator = (declarator: Node) => {
			const id = (declarator as AnyNode).id as Node;
			if (!BINDING_IDENT.has(id) && !OBJECT_BINDING_PATTERN.has(id)) return;
			if (!isRenderResultDeclarator(detector, declarator)) return;
			if (BINDING_IDENT.has(id)) {
				resultName = id.text;
				return;
			}
			for (const prop of (id as AnyNode).properties as readonly Node[]) {
				if (OBJECT_BINDING_SHORTHAND.has(prop)) {
					// upstream: a default (`{ container = x }`) is an AssignmentPattern, not an Identifier
					const ident = (prop as AnyNode).identifier as Node;
					if (ident.text === 'container' && !(prop as AnyNode).init) containerName = 'container';
				} else if (OBJECT_BINDING_PROPERTY.has(prop)) {
					const key = (prop as AnyNode).member as Node;
					if (!LITERAL_MEMBER_NAME.has(key) || identName(key) !== 'container') continue;
					if ((prop as AnyNode).init) return;
					const value = (prop as AnyNode).pattern as Node;
					if (BINDING_IDENT.has(value)) containerName = value.text;
					else if (OBJECT_BINDING_PATTERN.has(value)) {
						for (const inner of (value as AnyNode).properties as readonly Node[]) {
							if (OBJECT_BINDING_SHORTHAND.has(inner)) containerProps.add(((inner as AnyNode).identifier as Node).text);
							else if (OBJECT_BINDING_PROPERTY.has(inner) && LITERAL_MEMBER_NAME.has((inner as AnyNode).member as Node))
								containerProps.add(identName((inner as AnyNode).member as Node));
						}
					}
					return;
				}
			}
		};
		const pathOf = (ident: Node): string[] | undefined => {
			const name = identName(ident);
			if (name === containerName) return ['container'];
			const resolved = renderResultPath(detector, ident);
			if (resolved) return resolved;
			if (name === resultName) return [];
			if (containerProps.has(name)) return ['container', name];
			return undefined;
		};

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
					const path = pathOf(objectId);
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

		return (node) => {
			if (VARIABLE_DECLARATOR.has(node)) {
				trackDeclarator(node);
				return;
			}
			const call = node;
			const callee = unwrapParens((call as AnyNode).callee as Node);
			if (MEMBER.has(callee)) {
				checkMemberChain(callee);
				return;
			}
			const id = asIdentifier(callee);
			if (!id) return;
			// `const { container: { querySelector } } = render(); querySelector()`
			const path = pathOf(id);
			if (path && path.length === 2 && path[0] === 'container') report({ node: call, messageId: 'noContainer' });
		};
	},
});
