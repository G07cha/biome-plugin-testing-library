import {
	CALL,
	IDENT_EXPR,
	LITERAL_MEMBER_NAME,
	MEMBER,
	OBJECT_BINDING_PROPERTY,
	OBJECT_BINDING_SHORTHAND,
	OBJECT_EXPR,
	VARIABLE_DECLARATOR,
} from '../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	callArgs,
	deepestIdentifier,
	esParent,
	exprOf,
	identName,
	memberObject,
	type Node,
	unwrapParens,
} from '../cst/nav';
import { nodeKinds } from '../runtime/api';
import { defineTestingLibraryRule } from '../runtime/define';
import { bindingOf } from '../semantic/origin';
import type { Detector } from '../testing-library/detector';
import { isRenderOrWrapperCallee } from '../testing-library/render';
import { resolveToTestingLibraryFn } from '../testing-library/resolve';
import { QUERY_TRIGGERS } from '../testing-library/triggers';

const ALLOWED_RENDER_PROPERTIES_FOR_DESTRUCTURING = ['container', 'baseElement'];

/** ESTree `Property` members of an object expression (incl. shorthand and methods). */
const OBJECT_PROPERTY = nodeKinds(
	'JS_PROPERTY_OBJECT_MEMBER',
	'JS_SHORTHAND_PROPERTY_OBJECT_MEMBER',
	'JS_METHOD_OBJECT_MEMBER',
	'JS_GETTER_OBJECT_MEMBER',
	'JS_SETTER_OBJECT_MEMBER',
);

/** Name of an object member whose ESTree key is a (non-computed) `Identifier`. */
function objectMemberKeyName(member: Node): string | undefined {
	const name = (member as AnyNode).name as Node;
	if (name.kind === 'JS_REFERENCE_IDENTIFIER') return name.text;
	if (LITERAL_MEMBER_NAME.has(name) && name.token('value')?.kind === 'IDENT') return identName(name);
	return undefined;
}

/** Upstream `usesContainerOrBaseElement`: `render(x, { container | baseElement })`. */
function usesContainerOrBaseElement(call: Node): boolean {
	const second = callArgs(call)[1];
	if (!second || !OBJECT_EXPR.has(second)) return false;
	return ((second as AnyNode).members as readonly Node[]).some((m) => {
		if (!OBJECT_PROPERTY.has(m)) return false;
		const key = objectMemberKeyName(m);
		return key !== undefined && ALLOWED_RENDER_PROPERTIES_FOR_DESTRUCTURING.includes(key);
	});
}

/** `callee` of a call when it's a plain identifier (ESTree `Identifier` callee). */
function identifierCallee(call: Node | undefined): Node | undefined {
	if (!call || !CALL.has(call)) return undefined;
	const c = unwrapParens((call as AnyNode).callee as Node | undefined);
	return c && IDENT_EXPR.has(c) ? asIdentifier(c) : undefined;
}

/**
 * Whether a declarator initialised with `call` makes its destructured queries
 * (or its identifier) safe: `within(…)`, or `render(…, { container | baseElement })`.
 */
function isWithinOrScopedRender(detector: Detector, call: Node, calleeId: Node): boolean {
	if (identName(calleeId) === 'within') return true;
	return isRenderOrWrapperCallee(detector, calleeId) && usesContainerOrBaseElement(call);
}

/**
 * Upstream `safeDestructuredQueries`, resolved through the binding of a
 * directly called query: it's destructured (`const { getByText } = f()`) from
 * a call that isn't a Testing Library render, or that is `within(…)` or a
 * render with `container`/`baseElement` options.
 */
function isSafeDestructuredQuery(detector: Detector, id: Node): boolean {
	const binding = bindingOf(detector.file.model, id);
	if (!binding) return false;
	const decl = binding.syntax();
	const prop = decl.parent as Node;
	let key: string | undefined;
	if (OBJECT_BINDING_SHORTHAND.has(prop)) key = decl.text;
	else if (OBJECT_BINDING_PROPERTY.has(prop)) {
		const member = (prop as AnyNode).member as Node;
		if (LITERAL_MEMBER_NAME.has(member) && member.token('value')?.kind === 'IDENT') {
			key = identName(member);
		}
	}
	if (key !== identName(id)) return false;
	// property → property list → object pattern → declarator
	const declarator = prop.parent!.parent!.parent!;
	if (!VARIABLE_DECLARATOR.has(declarator)) return false;
	const init = unwrapParens((declarator as AnyNode).initializer?.expression as Node | undefined);
	const calleeId = identifierCallee(init);
	if (!init || !calleeId) return false;
	if (!isRenderOrWrapperCallee(detector, calleeId)) return true;
	return isWithinOrScopedRender(detector, init, calleeId);
}

/**
 * Upstream `withinDeclaredVariables`, resolved through the binding of the
 * query's object: `const x = within(…)` / `const x = render(…, { container })`.
 */
function isWithinDeclaredVariable(detector: Detector, id: Node): boolean {
	const binding = bindingOf(detector.file.model, id);
	if (!binding) return false;
	const declarator = binding.syntax().parent;
	if (!declarator || !VARIABLE_DECLARATOR.has(declarator)) return false;
	const init = unwrapParens((declarator as AnyNode).initializer?.expression as Node | undefined);
	const calleeId = identifierCallee(init);
	return !!init && !!calleeId && isWithinOrScopedRender(detector, init, calleeId);
}

export default defineTestingLibraryRule({
	name: 'prefer-screen-queries',
	biomeName: 'preferScreenQueries',
	description: 'Suggest using `screen` while querying',
	notes: [
		'Queries destructured from `within(…)` or from an unrelated call, and variables holding `within(…)`, are recognised through their semantic binding rather than by name: a same-named query or variable in another scope is checked on its own.',
		'Render wrappers (functions returning a `render` call) are resolved from the callee binding, so wrappers declared after their use (hoisted function declarations) are recognised too.',
		'Queries destructured from a render called with `container`/`baseElement` are allowed per binding; upstream allows the query *name* file-wide, so a same-named query destructured from another, plain `render()` is reported here but not upstream.',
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
		preferScreenQueries: 'Avoid destructuring queries from `render` result, use `screen.{{ name }}` instead',
	},
	schema: [],
	defaultOptions: [],
	visit: ['JS_CALL_EXPRESSION'],
	triggers: () => QUERY_TRIGGERS,
	create({ detector, file, report }) {
		const reportInvalidUsage = (id: Node) =>
			report({ node: id, messageId: 'preferScreenQueries', data: { name: identName(id) } });

		return (call) => {
			const id = deepestIdentifier(call);
			if (!id || !detector.isBuiltInQuery(id)) return;

			const parent = id.kind === 'JS_NAME' ? id.parent : esParent(exprOf(id));
			if (!parent || !MEMBER.has(parent)) {
				if (!isSafeDestructuredQuery(detector, id)) reportInvalidUsage(id);
				return;
			}

			const object = memberObject(parent);
			const objectCallee = identifierCallee(object);
			if (
				object &&
				objectCallee &&
				identName(objectCallee) !== 'within' &&
				isRenderOrWrapperCallee(detector, objectCallee) &&
				!usesContainerOrBaseElement(object)
			) {
				reportInvalidUsage(id);
				return;
			}

			const objectId = object && IDENT_EXPR.has(object) ? asIdentifier(object) : undefined;
			if (!objectId) return;
			if (identName(objectId) === 'screen' || isWithinDeclaredVariable(detector, objectId)) return;
			const resolved = resolveToTestingLibraryFn(file, call);
			if (resolved?.original === 'screen') return;
			reportInvalidUsage(id);
		};
	},
});
