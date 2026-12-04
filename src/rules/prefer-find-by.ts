import {
	ARROW,
	AWAIT,
	CALL,
	COMPUTED_MEMBER,
	MEMBER,
	OBJECT_BINDING_PATTERN,
	OBJECT_BINDING_PROPERTY,
	OBJECT_BINDING_SHORTHAND,
	OBJECT_EXPR,
	STATIC_MEMBER,
	VARIABLE_DECLARATOR,
	VARIABLE_STATEMENT,
} from '../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	bodyStatements,
	deepestIdentifier,
	esParent,
	identName,
	isAsyncFunction,
	isNode,
	leadingTriviaText,
	type Node,
	textRange,
	trailingTriviaText,
	unwrapParens,
} from '../cst/nav';
import type { Fixer } from '../fix/fixer';
import { defineTestingLibraryRule } from '../runtime/define';
import { bindingOf } from '../semantic/origin';
import type { Detector } from '../testing-library/detector';

// ---------------------------------------------------------------------------
// ESTree-shaped accessors. Optional chains are wrapped in a `ChainExpression`
// in ESTree, so an optional call/member chain is neither a CallExpression nor
// a MemberExpression at its top; parentheses are transparent.
// ---------------------------------------------------------------------------

function hasOptionalToken(n: Node): boolean {
	return n.childrenWithTokens().some((c) => !isNode(c) && c.kind === 'QUESTIONDOT');
}

/** Whether the (unparenthesised) chain starting at `n` contains an optional link. */
function isOptionalChain(n: Node): boolean {
	let current: Node | undefined = n;
	while (current && (CALL.has(current) || MEMBER.has(current))) {
		if (hasOptionalToken(current)) return true;
		current = CALL.has(current) ? (current as AnyNode).callee : (current as AnyNode).object;
	}
	return false;
}

function asCall(node: Node | undefined): Node | undefined {
	const n = unwrapParens(node);
	return n && CALL.has(n) && !isOptionalChain(n) ? n : undefined;
}

function asMember(node: Node | undefined): Node | undefined {
	const n = unwrapParens(node);
	return n && MEMBER.has(n) && !isOptionalChain(n) ? n : undefined;
}

/** ESTree `Identifier` (plain identifier expression), or undefined. */
function asId(node: Node | undefined): Node | undefined {
	const id = asIdentifier(node);
	return id && id.kind === 'JS_REFERENCE_IDENTIFIER' ? id : undefined;
}

function calleeOf(call: Node): Node | undefined {
	return unwrapParens((call as AnyNode).callee);
}

function objectOf(member: Node): Node | undefined {
	return unwrapParens((member as AnyNode).object);
}

/** ESTree `MemberExpression.property` when it is an `Identifier`. */
function propertyId(member: Node): Node | undefined {
	if (STATIC_MEMBER.has(member)) {
		const m = (member as AnyNode).member as Node | undefined;
		return m && m.kind === 'JS_NAME' ? m : undefined;
	}
	if (COMPUTED_MEMBER.has(member)) return asId((member as AnyNode).member);
	return undefined;
}

/** ESTree `MemberExpression.object` when it is an `Identifier`. */
function objectId(member: Node): Node | undefined {
	return asId(objectOf(member));
}

function argsOf(call: Node): Node[] {
	const args = (call as AnyNode).arguments;
	if (!args) return [];
	return (args.args as readonly Node[]).map((a) => unwrapParens(a));
}

function firstArg(call: Node): Node | undefined {
	return argsOf(call)[0];
}

/** `expect(<call>)`'s inner call, given `expect(<call>)`. */
function firstArgCall(call: Node | undefined): Node | undefined {
	return call ? asCall(firstArg(call)) : undefined;
}

export function getFindByQueryVariant(queryMethod: string): 'findAllBy' | 'findBy' {
	return queryMethod.includes('All') ? 'findAllBy' : 'findBy';
}

function fullSource(root: Node): string {
	return leadingTriviaText(root) + root.text + trailingTriviaText(root);
}

// ---------------------------------------------------------------------------
// Upstream shape helpers, over the arrow function's expression body (a call).
// ---------------------------------------------------------------------------

function getWrongQueryNameInAssertion(body: Node): Node | undefined {
	const callee = asMember(calleeOf(body));
	if (!callee) return undefined;
	const object = objectOf(callee);

	// expect(getByText).toBeInTheDocument() shape
	const inner = firstArgCall(asCall(object));
	const innerCalleeId = inner ? asId(calleeOf(inner)) : undefined;
	if (innerCalleeId) return innerCalleeId;

	const property = propertyId(callee);
	if (!property) return undefined;

	// expect(screen.getByText).toBeInTheDocument() shape
	const innerMember = inner ? asMember(calleeOf(inner)) : undefined;
	const innerMemberProp = innerMember ? propertyId(innerMember) : undefined;
	if (innerMemberProp) return innerMemberProp;

	const objectMember = asMember(object);
	const negatedInner = objectMember ? firstArgCall(asCall(objectOf(objectMember))) : undefined;

	// expect(screen.getByText).not shape
	const negatedMember = negatedInner ? asMember(calleeOf(negatedInner)) : undefined;
	const negatedMemberProp = negatedMember ? propertyId(negatedMember) : undefined;
	if (negatedMemberProp) return negatedMemberProp;

	// expect(getByText).not shape
	const negatedId = negatedInner ? asId(calleeOf(negatedInner)) : undefined;
	if (negatedId) return negatedId;

	return property;
}

function getWrongQueryName(detector: Detector, body: Node): Node | undefined {
	const calleeId = asId(calleeOf(body));
	if (calleeId && detector.isSyncQuery(calleeId)) return calleeId;
	return getWrongQueryNameInAssertion(body);
}

function getCaller(body: Node): string | undefined {
	const callee = asMember(calleeOf(body));
	if (!callee) return undefined;
	const object = objectOf(callee);

	// () => screen.getByText
	const objId = asId(object);
	if (objId) return identName(objId);

	// expect()
	const expectCall = asCall(object);
	if (expectCall && asId(calleeOf(expectCall))) {
		const inner = firstArgCall(expectCall);
		const innerMember = inner ? asMember(calleeOf(inner)) : undefined;
		const id = innerMember ? objectId(innerMember) : undefined;
		if (id) return identName(id);
	}

	// expect().not
	const objectMember = asMember(object);
	const inner = objectMember ? firstArgCall(asCall(objectOf(objectMember))) : undefined;
	const innerMember = inner ? asMember(calleeOf(inner)) : undefined;
	const id = innerMember ? objectId(innerMember) : undefined;
	if (id) return identName(id);

	return undefined;
}

function isSyncQueryShape(detector: Detector, body: Node): boolean {
	const calleeNode = calleeOf(body);
	const calleeId = asId(calleeNode);
	if (calleeId && detector.isSyncQuery(calleeId)) return true;

	const callee = asMember(calleeNode);
	if (!callee) return false;

	const inner = firstArgCall(asCall(objectOf(callee)));
	const innerId = inner ? asId(calleeOf(inner)) : undefined;
	if (innerId && detector.isSyncQuery(innerId) && detector.isPresenceAssert(callee)) return true;

	const objectMember = asMember(objectOf(callee));
	const negatedInner = objectMember ? firstArgCall(asCall(objectOf(objectMember))) : undefined;
	const negatedId = negatedInner ? asId(calleeOf(negatedInner)) : undefined;
	return !!negatedId && !!objectMember && detector.isSyncQuery(negatedId) && detector.isPresenceAssert(objectMember);
}

function isScreenSyncQuery(detector: Detector, body: Node): boolean {
	const callee = asMember(calleeOf(body));
	if (!callee) return false;
	const property = propertyId(callee);
	if (!property) return false;

	const object = objectOf(callee);
	if (!asId(object) && !asCall(object) && !asMember(object)) return false;

	const inner = firstArgCall(asCall(object));
	const isWrappedInPresenceAssert =
		detector.isPresenceAssert(callee) &&
		!!inner &&
		!!asMember(calleeOf(inner)) &&
		!!objectId(asMember(calleeOf(inner)) as Node);

	const objectMember = asMember(object);
	const isWrappedInNegatedPresenceAssert =
		!!objectMember &&
		detector.isPresenceAssert(objectMember) &&
		(() => {
			const negatedInner = firstArgCall(asCall(objectOf(objectMember)));
			return !!negatedInner && !!asMember(calleeOf(negatedInner));
		})();

	return detector.isSyncQuery(property) || isWrappedInPresenceAssert || isWrappedInNegatedPresenceAssert;
}

function getQueryArguments(call: Node): Node[] {
	const callee = asMember(calleeOf(call));
	if (callee) {
		const inner = firstArgCall(asCall(objectOf(callee)));
		if (inner) return argsOf(inner);
		const objectMember = asMember(objectOf(callee));
		const negatedInner = objectMember ? firstArgCall(asCall(objectOf(objectMember))) : undefined;
		if (negatedInner) return argsOf(negatedInner);
	}
	return argsOf(call);
}

/** Object binding pattern property key name, when it's an identifier (incl. shorthand). */
function patternPropertyKey(prop: Node): string | undefined {
	if (OBJECT_BINDING_SHORTHAND.has(prop)) {
		const id = (prop as AnyNode).identifier as Node | undefined;
		return id ? id.text : undefined;
	}
	if (OBJECT_BINDING_PROPERTY.has(prop)) {
		const key = (prop as AnyNode).member as Node | undefined;
		if (!key) return undefined;
		if (key.kind === 'JS_LITERAL_MEMBER_NAME') {
			return key.token('value')?.kind === 'IDENT' ? identName(key) : undefined;
		}
		if (key.kind === 'JS_COMPUTED_MEMBER_NAME') {
			const id = asId((key as AnyNode).expression);
			return id ? identName(id) : undefined;
		}
	}
	return undefined;
}

/**
 * Upstream `findRenderDefinitionDeclaration` + destructuring extension: when the
 * query identifier is bound by an object destructuring (`{ getByText } = …`),
 * the object pattern declaring it (resolved through the semantic binding).
 */
function declaringObjectPattern(detector: Detector, queryId: Node): Node | undefined {
	const binding = bindingOf(detector.file.model, queryId);
	if (!binding) return undefined;
	const decl = binding.syntax();
	const prop = decl.parent;
	// ESTree: the declared identifier's parent must be the `Property` itself (a
	// default value would make it an `AssignmentPattern`).
	if (!prop || !(OBJECT_BINDING_SHORTHAND.has(prop) || OBJECT_BINDING_PROPERTY.has(prop))) return undefined;
	if ((prop as AnyNode).init) return undefined;
	const pattern = prop.parent?.parent;
	return pattern && OBJECT_BINDING_PATTERN.has(pattern) ? pattern : undefined;
}

export default defineTestingLibraryRule({
	name: 'prefer-find-by',
	biomeName: 'preferFindBy',
	description: 'Suggest using `find(All)By*` query instead of `waitFor` + `get(All)By*` to wait for elements',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		preferFindBy: 'Prefer `{{queryVariant}}{{queryMethod}}` query over using `waitFor` + `{{prevQuery}}`',
	},
	fixable: true,
	schema: [],
	defaultOptions: [],
	visit: ['JS_AWAIT_EXPRESSION'],
	create: ({ detector, report, root }) => {
		const reportInvalidUsage = (
			node: Node,
			data: { queryVariant: string; queryMethod: string; prevQuery: string },
			fix: (fixer: Fixer) => undefined | boolean | Fixer,
		) => report({ node, messageId: 'preferFindBy', data, fix });

		return (awaitExpression) => {
			const node = asCall((awaitExpression as AnyNode).argument);
			if (!node) return;
			const waitForId = asId(calleeOf(node));
			if (!waitForId || !detector.isAsyncUtil(waitForId, ['waitFor'])) return;

			const argument = firstArg(node);
			if (!argument || !ARROW.has(argument)) return;
			const arrowBody = (argument as AnyNode).body as Node | undefined;
			if (!arrowBody) return;

			if (arrowBody.kind === 'JS_FUNCTION_BODY') {
				if (!isAsyncFunction(argument)) return;
				reportAsyncBlock(node, awaitExpression, arrowBody);
				return;
			}

			const body = asCall(arrowBody);
			if (!body) return;

			if (isScreenSyncQuery(detector, body)) {
				reportScreenQuery(node, awaitExpression, body);
				return;
			}

			if (!isSyncQueryShape(detector, body)) return;
			reportSyncQuery(node, body);
		};

		function reportAsyncBlock(node: Node, awaitExpression: Node, block: Node) {
			let init: Node | undefined;
			for (const statement of bodyStatements(block)) {
				if (!VARIABLE_STATEMENT.has(statement)) continue;
				const declarators = (statement as AnyNode).declaration?.declarators as readonly Node[] | undefined;
				for (const declarator of declarators ?? []) {
					if (!VARIABLE_DECLARATOR.has(declarator)) continue;
					const value = unwrapParens((declarator as AnyNode).initializer?.expression as Node | undefined);
					if (!value || !AWAIT.has(value)) continue;
					const call = asCall((value as AnyNode).argument);
					if (!call) continue;
					const id = deepestIdentifier(calleeOf(call));
					if (id && detector.isFindQueryVariant(id)) {
						init = call;
						break;
					}
				}
				if (init) break;
			}
			if (!init) return;
			const queryIdentifier = deepestIdentifier(calleeOf(init));
			if (!queryIdentifier || !detector.isAsyncQuery(queryIdentifier)) return;

			const fullQueryMethod = identName(queryIdentifier);
			const queryMethod = fullQueryMethod.split('By')[1];
			if (!queryMethod) return;
			const queryVariant = getFindByQueryVariant(fullQueryMethod);

			reportInvalidUsage(node, { queryVariant, queryMethod, prevQuery: fullQueryMethod }, (fixer) => {
				const statement = esParent(awaitExpression);
				if (!statement) return false;
				const bodyText = block.text.slice(1, -1).trim();
				const source = fullSource(root);
				const start = textRange(statement).start;
				const indent = source.slice(source.lastIndexOf('\n', start - 1) + 1, start);
				const newText = bodyText
					.split('\n')
					.map((line) => line.trim())
					.join(`\n${indent}`);
				return fixer.replaceText(statement, newText);
			});
		}

		function reportScreenQuery(node: Node, awaitExpression: Node, body: Node) {
			const caller = getCaller(body);
			if (!caller) return;
			const fullQueryMethodNode = getWrongQueryName(detector, body);
			if (!fullQueryMethodNode) return;
			const fullQueryMethod = identName(fullQueryMethodNode);

			const waitOptions = argsOf(node)[1];
			const waitOptionsSourceCode = waitOptions && OBJECT_EXPR.has(waitOptions) ? `, ${waitOptions.text}` : '';

			const queryVariant = getFindByQueryVariant(fullQueryMethod);
			const callArguments = getQueryArguments(body);
			const queryMethod = fullQueryMethod.split('By')[1];
			if (!queryMethod) return;

			reportInvalidUsage(node, { queryVariant, queryMethod, prevQuery: fullQueryMethod }, (fixer) => {
				const findByCallText = `${caller}.${queryVariant}${queryMethod}(${callArguments
					.map((arg) => arg.text)
					.join(', ')}${waitOptionsSourceCode})`;

				const callee = asMember(calleeOf(body));
				if (!callee) return false;
				const property = propertyId(callee);
				const awaitParent = esParent(awaitExpression);
				if (awaitParent && VARIABLE_DECLARATOR.has(awaitParent)) {
					if (property && detector.isCustomQuery(property)) return false;
					return fixer.replaceText(node, findByCallText);
				}

				const object = asCall(objectOf(callee));
				if (!object) return false;
				const expectArg = firstArg(object);
				const originalExpect = body.text;
				const newExpect = originalExpect.replace(
					expectArg ? expectArg.text : fullSource(root),
					`await ${findByCallText}`,
				);
				return fixer.replaceText(awaitExpression, newExpect);
			});
		}

		function reportSyncQuery(node: Node, body: Node) {
			const fullQueryMethodNode = getWrongQueryName(detector, body);
			if (!fullQueryMethodNode) return;
			const fullQueryMethod = identName(fullQueryMethodNode);
			const queryMethod = fullQueryMethod.split('By')[1];
			if (!queryMethod) return;
			const queryVariant = getFindByQueryVariant(fullQueryMethod);
			const callArguments = getQueryArguments(body);

			reportInvalidUsage(node, { queryVariant, queryMethod, prevQuery: fullQueryMethod }, (fixer) => {
				const calleeId = asId(calleeOf(body));
				if (calleeId && detector.isCustomQuery(calleeId)) return false;
				const findByMethod = `${queryVariant}${queryMethod}`;
				fixer.replaceText(node, `${findByMethod}(${callArguments.map((arg) => arg.text).join(', ')})`);

				const pattern = declaringObjectPattern(detector, fullQueryMethodNode);
				if (!pattern) return fixer;
				const properties = ((pattern as AnyNode).properties ?? []) as readonly Node[];
				if (properties.some((p) => patternPropertyKey(p) === findByMethod)) return fixer;

				// The last token of a destructuring is always `}`: extend the pattern in front of it.
				const closing = pattern.token('rCurlyToken');
				if (!closing) return fixer;
				return fixer.insertTextBefore(closing, `, ${findByMethod}`);
			});
		}
	},
});
