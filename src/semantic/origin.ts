import {
	AWAIT,
	BINDING_IDENT,
	CALL,
	DEFAULT_IMPORT_SPECIFIER,
	IMPORT,
	IMPORT_CALL,
	NAMED_IMPORT_SPECIFIER,
	NAMESPACE_IMPORT_SPECIFIER,
	OBJECT_BINDING_PROPERTY,
	OBJECT_BINDING_SHORTHAND,
	SHORTHAND_IMPORT_SPECIFIER,
	VARIABLE_DECLARATOR,
} from '../cst/kinds';
import { type AnyNode, callArgs, identName, isIdentifier, type Node, stringValue, unwrapParens } from '../cst/nav';
import type { Binding, SemanticModel } from '../runtime/api';
import { nodeKinds } from '../runtime/api';

const REFERENCE = nodeKinds('JS_REFERENCE_IDENTIFIER', 'JSX_REFERENCE_IDENTIFIER', 'JS_IDENTIFIER_ASSIGNMENT');

export type OriginKind =
	/** `import { a } from 's'` / `import { a as b } from 's'` */
	| 'named'
	/** `import a from 's'` */
	| 'default'
	/** `import * as a from 's'` */
	| 'namespace'
	/** `const { a } = require('s')` / `const { a: b } = await import('s')` */
	| 'requireProperty'
	/** `const a = require('s')` */
	| 'requireModule';

export interface ImportOrigin {
	kind: OriginKind;
	/** Module specifier. */
	source: string;
	/** Imported name (`named`, `requireProperty`), else null. */
	imported: string | null;
	/** Local binding name. */
	local: string;
	/** Whether this is a type-only import. */
	typeOnly: boolean;
}

/** Resolves an identifier (reference or declaration) to its binding. */
export function bindingOf(model: SemanticModel, ident: Node | undefined): Binding | undefined {
	if (!ident) return undefined;
	try {
		if (REFERENCE.has(ident)) return model.binding(ident);
		if (BINDING_IDENT.has(ident)) return model.asBinding(ident);
	} catch {
		return undefined;
	}
	return undefined;
}

/** The module specifier of a `require('x')` call or `import('x')` (optionally awaited). */
export function requireSource(init: Node | undefined): string | undefined {
	let n = unwrapParens(init);
	if (n && AWAIT.has(n)) {
		const arg = unwrapParens(n.argument);
		if (arg && IMPORT_CALL.has(arg)) {
			const first = (arg as AnyNode).arguments?.args?.[0] as Node | undefined;
			return stringValue(first);
		}
		return undefined;
	}
	if (n && CALL.has(n) && isIdentifier(n.callee, 'require')) {
		return stringValue(callArgs(n)[0]);
	}
	n = undefined;
	return n;
}

function importSource(spec: Node): { source: string; typeOnly: boolean } | undefined {
	const imp = spec.ancestors().find((a) => IMPORT.has(a));
	if (!imp) return undefined;
	const clause = (imp as AnyNode).importClause as Node | undefined;
	const sourceNode = (clause as AnyNode)?.source as Node | undefined;
	const tok = sourceNode?.token('valueToken');
	if (!tok) return undefined;
	let typeOnly = false;
	try {
		typeOnly = !!clause?.token('typeToken');
	} catch {
		typeOnly = false;
	}
	return { source: tok.text.slice(1, -1), typeOnly };
}

/**
 * Describes where a binding comes from when it's an import (ES import or
 * `require`/`await import()` destructuring), following the binding's declaration.
 */
export function describeBinding(binding: Binding): ImportOrigin | undefined {
	const decl = binding.syntax();
	const parent = decl.parent;
	if (!parent) return undefined;
	const local = decl.text;

	if (SHORTHAND_IMPORT_SPECIFIER.has(parent) || NAMED_IMPORT_SPECIFIER.has(parent)) {
		const src = importSource(parent);
		if (!src) return undefined;
		const specType = !!(parent as AnyNode).typeToken;
		let imported = local;
		if (NAMED_IMPORT_SPECIFIER.has(parent)) {
			const nameNode = parent.name as Node | undefined;
			const tok = nameNode?.token('value');
			imported = tok ? (tok.kind === 'IDENT' ? tok.text : tok.text.slice(1, -1)) : local;
		}
		return { kind: 'named', source: src.source, imported, local, typeOnly: src.typeOnly || specType };
	}
	if (DEFAULT_IMPORT_SPECIFIER.has(parent)) {
		const src = importSource(parent);
		if (!src) return undefined;
		return { kind: 'default', source: src.source, imported: null, local, typeOnly: src.typeOnly };
	}
	if (NAMESPACE_IMPORT_SPECIFIER.has(parent)) {
		const src = importSource(parent);
		if (!src) return undefined;
		return { kind: 'namespace', source: src.source, imported: null, local, typeOnly: src.typeOnly };
	}
	if (VARIABLE_DECLARATOR.has(parent)) {
		const source = requireSource(parent.initializer?.expression);
		if (source === undefined) return undefined;
		return { kind: 'requireModule', source, imported: null, local, typeOnly: false };
	}
	if (OBJECT_BINDING_SHORTHAND.has(parent) || OBJECT_BINDING_PROPERTY.has(parent)) {
		// property → list → pattern → declarator
		const pattern = parent.parent?.parent;
		const declarator = pattern?.parent;
		if (!declarator || !VARIABLE_DECLARATOR.has(declarator)) return undefined;
		const source = requireSource(declarator.initializer?.expression);
		if (source === undefined) return undefined;
		let imported = local;
		if (OBJECT_BINDING_PROPERTY.has(parent)) {
			const key = parent.member as Node | undefined;
			if (key?.kind !== 'JS_LITERAL_MEMBER_NAME') return undefined;
			imported = identName(key);
		}
		return { kind: 'requireProperty', source, imported, local, typeOnly: false };
	}
	return undefined;
}

/**
 * Where an identifier comes from: an import description, `'local'` for any
 * other local declaration, or `undefined` for globals/unresolved names.
 */
export function origin(model: SemanticModel, ident: Node | undefined): ImportOrigin | 'local' | undefined {
	const binding = bindingOf(model, ident);
	if (!binding) return undefined;
	return describeBinding(binding) ?? 'local';
}

/** Declarator (`const x = …`) declaring a binding, if it is a plain identifier declarator. */
export function declaratorOf(binding: Binding): Node | undefined {
	const parent = binding.syntax().parent;
	return parent && VARIABLE_DECLARATOR.has(parent) ? parent : undefined;
}

/** Initializer expression of the declarator declaring `binding`, parens stripped. */
export function initializerOf(binding: Binding): Node | undefined {
	const declarator = declaratorOf(binding);
	return declarator ? unwrapParens((declarator as AnyNode).initializer?.expression) : undefined;
}
