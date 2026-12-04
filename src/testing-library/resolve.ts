import { CALL, COMPUTED_MEMBER, IDENT_EXPR, STATIC_MEMBER } from '../cst/kinds';
import { type AnyNode, isStringNode, type Node, unwrapParens } from '../cst/nav';
import { origin } from '../semantic/origin';
import { isTestingLibraryModule } from './constants';
import type { FileContext } from './file-context';

/**
 * Root of upstream `getNodeChain`: the first accessor of a chain made only of
 * identifiers, string literals, member and call expressions
 * (`screen.getByText('a').click()` → `screen`). Returns `undefined` when the
 * chain contains anything else (`this`, `await`, TS wrappers, numeric keys, …).
 */
export function nodeChainRoot(node: Node | undefined): Node | undefined {
	const n = unwrapParens(node);
	if (!n) return undefined;
	if (IDENT_EXPR.has(n)) return (n as AnyNode).name ?? undefined;
	if (isStringNode(n)) return n;
	if (STATIC_MEMBER.has(n)) {
		const member = (n as AnyNode).member as Node | undefined;
		if (member?.kind !== 'JS_NAME') return undefined;
		return nodeChainRoot((n as AnyNode).object);
	}
	if (COMPUTED_MEMBER.has(n)) {
		if (!nodeChainRoot((n as AnyNode).member)) return undefined;
		return nodeChainRoot((n as AnyNode).object);
	}
	if (CALL.has(n)) return nodeChainRoot((n as AnyNode).callee);
	return undefined;
}

export interface ResolvedTestingLibraryFn {
	/** Imported name (`null` for a default import). */
	original: string | null;
	local: string;
}

/**
 * Upstream `resolveToTestingLibraryFn`: resolves the root of the call's chain
 * through its binding to a value import (named or default) or a destructured
 * `require()`/`await import()` property from a Testing Library module
 * (official, or the `utils-module` setting).
 */
export function resolveToTestingLibraryFn(file: FileContext, call: Node): ResolvedTestingLibraryFn | null {
	const root = nodeChainRoot(call);
	if (root?.kind !== 'JS_REFERENCE_IDENTIFIER') return null;
	const o = origin(file.model, root);
	if (!o || o === 'local') return null;
	if (o.kind === 'namespace' || o.kind === 'requireModule') return null;
	if (o.kind === 'named' && o.typeOnly) return null;
	if (!isTestingLibraryModule(o.source, file.customModuleSetting)) return null;
	return { original: o.imported, local: o.local };
}
