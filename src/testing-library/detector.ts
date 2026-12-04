import { CALL, COMPUTED_MEMBER, MEMBER, STATIC_MEMBER } from '../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	callee,
	deepestIdentifier,
	esParent,
	exprOf,
	identName,
	isIdentifier,
	memberObject,
	memberProperty,
	memberPropertyName,
	type Node,
	propertyIdentifier,
	referenceNode,
	unwrapParens,
} from '../cst/nav';
import { origin } from '../semantic/origin';
import {
	ABSENCE_MATCHERS,
	ALL_QUERIES_COMBINATIONS,
	ASYNC_UTILS,
	CREATE_EVENT_NAME,
	DEBUG_UTILS,
	FIRE_EVENT_NAME,
	isTestingLibraryModule,
	PRESENCE_MATCHERS,
	REACT_DOM_TEST_UTILS_PACKAGE,
	RENDER_NAME,
	USER_EVENT_NAME,
} from './constants';
import type { FileContext } from './file-context';

const QUERY_PATTERN = /^(get|query|find)(All)?By.+$/;

export interface AssertNodeInfo {
	matcher: string | null;
	isNegated: boolean;
}

/**
 * Upstream `getAssertNodeInfo` for a member expression `expect(x).<matcher>` /
 * `expect(x).not.<matcher>`.
 */
export function getAssertNodeInfo(member: Node): AssertNodeInfo {
	const empty: AssertNodeInfo = { matcher: null, isNegated: false };
	if (!MEMBER.has(member)) return empty;
	const object = memberObject(member);
	if (!object || !CALL.has(object)) return empty;
	if (!isIdentifier(callee(object), 'expect')) return empty;
	let matcher: string | null = memberPropertyName(member) ?? null;
	const isNegated = matcher === 'not';
	if (isNegated) {
		const parent = esParent(member);
		matcher = parent && MEMBER.has(parent) ? (memberPropertyName(parent) ?? null) : null;
	}
	if (!matcher) return empty;
	return { matcher, isNegated };
}

/**
 * Testing Library detection helpers (upstream `DetectionHelpers`), taking CST
 * identifier-like nodes. Origin checks use semantic bindings (§4.4).
 */
export class Detector {
	constructor(readonly file: FileContext) {}

	// -- module / reporting ---------------------------------------------------

	canReportErrors(skipRuleReportingCheck = false): boolean {
		return skipRuleReportingCheck || this.file.isTestingLibraryImported();
	}

	isAggressiveModuleReportingEnabled(): boolean {
		return this.file.isAggressiveModuleReportingEnabled();
	}

	/**
	 * Whether the root identifier of `node`'s chain is imported from a Testing
	 * Library module (official or `utils-module`), resolved through its binding.
	 */
	isNodeComingFromTestingLibrary(node: Node): boolean {
		const ref = propertyIdentifier(node.kind === 'JS_NAME' ? referenceNode(node) : node);
		if (!ref) return false;
		const o = origin(this.file.model, ref);
		if (!o || o === 'local' || o.typeOnly || o.kind === 'default') return false;
		return isTestingLibraryModule(o.source, this.file.customModuleSetting);
	}

	/** Import origin of the chain root of `node` when it comes from a TL module. */
	private testingLibraryOrigin(node: Node) {
		const refNode = referenceNode(node);
		const ref = propertyIdentifier(refNode);
		if (!ref) return { ref: undefined, originalName: undefined };
		const o = origin(this.file.model, ref);
		let originalName: string | undefined;
		if (
			o &&
			o !== 'local' &&
			o.kind === 'named' &&
			o.imported &&
			o.imported !== o.local &&
			isTestingLibraryModule(o.source, this.file.customModuleSetting)
		) {
			originalName = o.imported;
		}
		return { ref, originalName };
	}

	/** Upstream `isPotentialTestingLibraryFunction`. */
	isPotentialTestingLibraryFunction(
		node: Node | undefined,
		matches: (name: string, originalName?: string) => boolean,
	): boolean {
		if (!node) return false;
		const { ref, originalName } = this.testingLibraryOrigin(node);
		if (!ref) return false;
		if (!matches(identName(node), originalName)) return false;
		if (this.file.isAggressiveModuleReportingEnabled()) return true;
		return this.isNodeComingFromTestingLibrary(ref);
	}

	// -- queries --------------------------------------------------------------

	isQuery(node: Node): boolean {
		const name = identName(node);
		if (!QUERY_PATTERN.test(name)) return false;
		if (this.file.isAggressiveQueryReportingEnabled()) return true;
		const custom = this.file.getCustomQueries();
		return ALL_QUERIES_COMBINATIONS.includes(name) || custom.some((p) => new RegExp(p).test(name));
	}

	isGetQueryVariant(node: Node): boolean {
		return this.isQuery(node) && identName(node).startsWith('get');
	}

	isQueryQueryVariant(node: Node): boolean {
		return this.isQuery(node) && identName(node).startsWith('query');
	}

	isFindQueryVariant(node: Node): boolean {
		return this.isQuery(node) && identName(node).startsWith('find');
	}

	isSyncQuery(node: Node): boolean {
		return this.isGetQueryVariant(node) || this.isQueryQueryVariant(node);
	}

	isAsyncQuery(node: Node): boolean {
		return this.isFindQueryVariant(node);
	}

	isCustomQuery(node: Node): boolean {
		return this.isQuery(node) && !ALL_QUERIES_COMBINATIONS.includes(identName(node));
	}

	isBuiltInQuery(node: Node): boolean {
		return this.isQuery(node) && ALL_QUERIES_COMBINATIONS.includes(identName(node));
	}

	// -- utils ----------------------------------------------------------------

	isAsyncUtil(node: Node, validNames: readonly string[] = ASYNC_UTILS): boolean {
		return this.isPotentialTestingLibraryFunction(
			node,
			(name, original) => validNames.includes(name) || (!!original && validNames.includes(original)),
		);
	}

	isFireEventUtil(node: Node): boolean {
		return this.isPotentialTestingLibraryFunction(
			node,
			(name, original) => name === FIRE_EVENT_NAME || original === FIRE_EVENT_NAME,
		);
	}

	private userEventName(): string | undefined {
		const found = this.file.findImportedUserEventName();
		if (found) return found;
		return this.file.isAggressiveModuleReportingEnabled() ? USER_EVENT_NAME : undefined;
	}

	isUserEventUtil(node: Node): boolean {
		const name = this.userEventName();
		return !!name && identName(node) === name;
	}

	/** Upstream `isFireEventMethod`. */
	isFireEventMethod(node: Node): boolean {
		const spec = this.file.findImportedTestingLibraryUtilSpecifier(FIRE_EVENT_NAME);
		let fireEventUtilName: string | undefined;
		if (spec) fireEventUtilName = spec.local;
		else if (this.file.isAggressiveModuleReportingEnabled()) fireEventUtilName = FIRE_EVENT_NAME;
		if (!fireEventUtilName) return false;

		const name = identName(node);
		const parent = esParent(exprOf(node));
		const parentMember = parent && MEMBER.has(parent) ? parent : undefined;
		const parentCall = parent && CALL.has(parent) ? parent : undefined;
		if (!parentMember && !parentCall) return false;
		if (parentCall) return name === fireEventUtilName || name === FIRE_EVENT_NAME;

		const member = parentMember as Node;
		const object = memberObject(member);
		const property = memberProperty(member);
		const memberParent = esParent(member);

		const regularCall =
			isIdentifier(object, fireEventUtilName) &&
			!!memberParent &&
			CALL.has(memberParent) &&
			name !== FIRE_EVENT_NAME &&
			name !== fireEventUtilName;

		const wildcardCall =
			!!object &&
			MEMBER.has(object) &&
			isIdentifier(memberObject(object), fireEventUtilName) &&
			isIdentifier(memberProperty(object), FIRE_EVENT_NAME) &&
			name !== FIRE_EVENT_NAME &&
			name !== fireEventUtilName;

		const wildcardCallWithCallExpression =
			isIdentifier(object, fireEventUtilName) &&
			isIdentifier(property, FIRE_EVENT_NAME) &&
			!(memberParent && MEMBER.has(memberParent)) &&
			name === FIRE_EVENT_NAME &&
			name !== fireEventUtilName;

		return regularCall || wildcardCall || wildcardCallWithCallExpression;
	}

	/** Upstream `isUserEventMethod`; `setupVars` are names bound to `userEvent.setup()` results. */
	isUserEventMethod(node: Node, setupVars?: ReadonlySet<string>): boolean {
		const userEventName = this.userEventName();
		const parent = esParent(exprOf(node));
		if (!parent || !MEMBER.has(parent)) return false;
		const name = identName(node);
		const object = memberObject(parent);
		const objectId = asIdentifier(object);
		if (
			(userEventName && (name === userEventName || name === USER_EVENT_NAME)) ||
			(objectId && identName(objectId) === name)
		) {
			return false;
		}
		if (userEventName && objectId && identName(objectId) === userEventName) return true;
		if (setupVars && objectId && setupVars.has(identName(objectId))) return true;
		return false;
	}

	isRenderUtil(node: Node): boolean {
		return this.isPotentialTestingLibraryFunction(node, (name, original) => {
			if (this.file.isAggressiveRenderReportingEnabled()) {
				return name.toLowerCase().includes(RENDER_NAME);
			}
			return [RENDER_NAME, ...this.file.getCustomRenders()].some(
				(valid) => valid === name || (!!original && valid === original),
			);
		});
	}

	/** Upstream `isCreateEventUtil` (accepts a call expression or an identifier). */
	isCreateEventUtil(node: Node): boolean {
		const matches = (name: string, original?: string) => name === CREATE_EVENT_NAME || original === CREATE_EVENT_NAME;
		const n = unwrapParens(node);
		if (CALL.has(n)) {
			const c = callee(n);
			if (c && MEMBER.has(c)) {
				const obj = memberObject(c);
				const objId = asIdentifier(obj);
				if (objId) return this.isPotentialTestingLibraryFunction(objId, matches);
				if (obj && MEMBER.has(obj)) {
					const prop = memberProperty(obj);
					const propId = STATIC_MEMBER.has(obj) ? prop : COMPUTED_MEMBER.has(obj) ? asIdentifier(prop) : undefined;
					if (propId && propId.kind === 'JS_NAME') return this.isPotentialTestingLibraryFunction(propId, matches);
					if (propId) return this.isPotentialTestingLibraryFunction(propId, matches);
				}
			}
		}
		return this.isPotentialTestingLibraryFunction(deepestIdentifier(n), matches);
	}

	/** Upstream `isRenderVariableDeclarator` for a `JS_VARIABLE_DECLARATOR`. */
	isRenderVariableDeclarator(declarator: Node): boolean {
		const init = (declarator as AnyNode).initializer?.expression as Node | undefined;
		if (!init) return false;
		const id = deepestIdentifier(init);
		return !!id && this.isRenderUtil(id);
	}

	isDebugUtil(node: Node, validNames: readonly string[] = DEBUG_UTILS): boolean {
		const parent = esParent(exprOf(node));
		const isBuiltInConsole = !!parent && MEMBER.has(parent) && isIdentifier(memberObject(parent), 'console');
		return (
			!isBuiltInConsole &&
			this.isPotentialTestingLibraryFunction(
				node,
				(name, original) => validNames.includes(name) || (!!original && validNames.includes(original)),
			)
		);
	}

	/** Upstream `isActUtil`: TL `act` (Aggressive Reporting applies) or `react-dom/test-utils` `act`. */
	isActUtil(node: Node): boolean {
		const isTestingLibraryAct = this.isPotentialTestingLibraryFunction(
			node,
			(name, original) => name === 'act' || original === 'act',
		);
		if (isTestingLibraryAct) return true;
		if (!this.file.importedReactDomTestUtilsNode) return false;
		const ref = propertyIdentifier(referenceNode(node));
		if (!ref) return false;
		const o = origin(this.file.model, ref);
		return !!o && o !== 'local' && o.source === REACT_DOM_TEST_UTILS_PACKAGE && o.kind !== 'default';
	}

	isTestingLibraryUtil(node: Node): boolean {
		return (
			this.isAsyncUtil(node) ||
			this.isQuery(node) ||
			this.isRenderUtil(node) ||
			this.isFireEventMethod(node) ||
			this.isUserEventMethod(node) ||
			this.isActUtil(node) ||
			this.isCreateEventUtil(node)
		);
	}

	// -- asserts --------------------------------------------------------------

	isPresenceAssert(member: Node): boolean {
		const { matcher, isNegated } = getAssertNodeInfo(member);
		if (!matcher) return false;
		return isNegated
			? (ABSENCE_MATCHERS as readonly string[]).includes(matcher)
			: (PRESENCE_MATCHERS as readonly string[]).includes(matcher);
	}

	isAbsenceAssert(member: Node): boolean {
		const { matcher, isNegated } = getAssertNodeInfo(member);
		if (!matcher) return false;
		return isNegated
			? (PRESENCE_MATCHERS as readonly string[]).includes(matcher)
			: (ABSENCE_MATCHERS as readonly string[]).includes(matcher);
	}

	isMatchingAssert(member: Node, matcherName: string): boolean {
		return getAssertNodeInfo(member).matcher === matcherName;
	}
}
