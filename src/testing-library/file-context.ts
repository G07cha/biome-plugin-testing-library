import {
	BINDING_IDENT,
	CALL,
	DEFAULT_IMPORT_SPECIFIER,
	IMPORT,
	NAMED_IMPORT_SPECIFIER,
	NAMESPACE_IMPORT_SPECIFIER,
	OBJECT_BINDING_PATTERN,
	OBJECT_BINDING_PROPERTY,
	OBJECT_BINDING_SHORTHAND,
	SHORTHAND_IMPORT_SPECIFIER,
	VARIABLE_DECLARATOR,
} from '../cst/kinds';
import { type AnyNode, callArgs, esParent, identName, isIdentifier, type Node, stringValue, unquote } from '../cst/nav';
import type { SemanticModel } from '../runtime/api';
import { nodeKinds } from '../runtime/api';
import {
	isCustomTestingLibraryModule,
	isOfficialTestingLibraryModule,
	REACT_DOM_TEST_UTILS_PACKAGE,
	USER_EVENT_MODULE,
} from './constants';
import { SETTING_OPTION_OFF, type TestingLibrarySettings } from './settings';

const IMPORT_OR_CALL = nodeKinds('JS_IMPORT', 'JS_CALL_EXPRESSION');
const IMPORT_ONLY = nodeKinds('JS_IMPORT');

/**
 * Whether the file may contain a `require(…)` call: scanning every call expression
 * is a large part of the per-file cost, and most test files have none. A unicode
 * escape could spell the identifier, so `\u` also forces the full scan.
 */
function mayRequire(source: string): boolean {
	return source.includes('require') || source.includes('\\u');
}

/** An import declaration or a `require()` call (upstream `ImportModuleNode`). */
export type ImportModule =
	| { type: 'import'; node: Node; source: string | undefined }
	| { type: 'require'; node: Node; source: string | undefined };

/**
 * The specifier found for a name in an import module (upstream `findImportSpecifier`):
 * - `specifier`: an import specifier (named or namespace); `local` is its local name
 * - `identifier`: for `require`, the declarator id or the destructured key
 */
export interface FoundSpecifier {
	type: 'named' | 'namespace' | 'identifier';
	/** The local binding name (for require-destructuring, the key name, like upstream). */
	local: string;
	/** For named specifiers, the imported name. */
	imported?: string;
	node: Node;
}

function importSourceOf(imp: Node): string {
	return unquote((imp as AnyNode).importClause.source.text);
}

/** Per-file facts computed once on the root visit (§4.2). */
export class FileContext {
	readonly importedTestingLibraryNodes: ImportModule[] = [];
	importedCustomModuleNode: ImportModule | null = null;
	importedUserEventLibraryNode: ImportModule | null = null;
	importedReactDomTestUtilsNode: ImportModule | null = null;
	/** Per-file memo tables for rule/detector analyses. */
	readonly memo = new Map<string, unknown>();

	constructor(
		readonly root: Node,
		readonly model: SemanticModel,
		readonly settings: TestingLibrarySettings,
		readonly filePath: string,
	) {
		this.collectImports();
	}

	get customModuleSetting(): string | undefined {
		return this.settings['testing-library/utils-module'];
	}

	/** Aggressive Reporting for modules: on unless `utils-module` is set. */
	isAggressiveModuleReportingEnabled(): boolean {
		return !this.customModuleSetting;
	}

	isAggressiveRenderReportingEnabled(): boolean {
		const s = this.settings['testing-library/custom-renders'];
		return s !== SETTING_OPTION_OFF && !(Array.isArray(s) && s.length > 0);
	}

	isAggressiveQueryReportingEnabled(): boolean {
		const s = this.settings['testing-library/custom-queries'];
		return s !== SETTING_OPTION_OFF && !(Array.isArray(s) && s.length > 0);
	}

	getCustomModule(): string | undefined {
		const s = this.customModuleSetting;
		return s && s !== SETTING_OPTION_OFF ? s : undefined;
	}

	getCustomRenders(): string[] {
		const s = this.settings['testing-library/custom-renders'];
		return !this.isAggressiveRenderReportingEnabled() && Array.isArray(s) ? s : [];
	}

	getCustomQueries(): string[] {
		const s = this.settings['testing-library/custom-queries'];
		return !this.isAggressiveQueryReportingEnabled() && Array.isArray(s) ? s : [];
	}

	private collectImports(): void {
		const customModule = this.getCustomModule();
		// IMPORT_ONLY is a subset of IMPORT_OR_CALL: the loop below handles both kinds.
		const kinds = mayRequire(this.root.text) ? IMPORT_OR_CALL : (IMPORT_ONLY as unknown as typeof IMPORT_OR_CALL);
		for (const node of this.root.descendants(kinds)) {
			if (IMPORT.has(node)) {
				const source = importSourceOf(node);
				const mod: ImportModule = { type: 'import', node, source };
				if (isOfficialTestingLibraryModule(source)) this.importedTestingLibraryNodes.push(mod);
				if (!this.importedCustomModuleNode && isCustomTestingLibraryModule(source, customModule)) {
					this.importedCustomModuleNode = mod;
				}
				if (!this.importedUserEventLibraryNode && source === USER_EVENT_MODULE) {
					this.importedUserEventLibraryNode = mod;
				}
				// upstream checks the user-event node here (sic), kept for parity
				if (!this.importedUserEventLibraryNode && source === REACT_DOM_TEST_UTILS_PACKAGE) {
					this.importedReactDomTestUtilsNode = mod;
				}
				continue;
			}
			if (!CALL.has(node) || !isIdentifier(node.callee, 'require')) continue;
			const values = callArgs(node)
				.map((a) => (a.kind === 'JS_STRING_LITERAL_EXPRESSION' ? stringValue(a) : undefined))
				.filter((v): v is string => v !== undefined);
			const first = callArgs(node)[0];
			const mod: ImportModule = {
				type: 'require',
				node,
				source: first?.kind === 'JS_STRING_LITERAL_EXPRESSION' ? stringValue(first) : undefined,
			};
			if (values.some(isOfficialTestingLibraryModule)) this.importedTestingLibraryNodes.push(mod);
			if (!this.importedCustomModuleNode && values.some((v) => isCustomTestingLibraryModule(v, customModule))) {
				this.importedCustomModuleNode = mod;
			}
			// upstream checks the custom-module node here (sic), kept for parity
			if (!this.importedCustomModuleNode && values.includes(USER_EVENT_MODULE)) {
				this.importedUserEventLibraryNode = mod;
			}
			if (!this.importedReactDomTestUtilsNode && values.includes(REACT_DOM_TEST_UTILS_PACKAGE)) {
				this.importedReactDomTestUtilsNode = mod;
			}
		}
	}

	getTestingLibraryImportNode(): ImportModule | null {
		return this.importedTestingLibraryNodes[0] ?? null;
	}

	getCustomModuleImportName(): string | undefined {
		return this.importedCustomModuleNode?.source;
	}

	/** Upstream `isTestingLibraryImported`. */
	isTestingLibraryImported(isStrict = false): boolean {
		const isSomeModuleImported = this.importedTestingLibraryNodes.length !== 0 || !!this.importedCustomModuleNode;
		return (!isStrict && this.isAggressiveModuleReportingEnabled()) || isSomeModuleImported;
	}

	/** Upstream `findImportedTestingLibraryUtilSpecifier`: looks in the custom module, else the first TL import. */
	findImportedTestingLibraryUtilSpecifier(name: string): FoundSpecifier | undefined {
		const mod = this.importedCustomModuleNode ?? this.getTestingLibraryImportNode();
		return mod ? findImportSpecifier(name, mod) : undefined;
	}

	/** Upstream `findImportedUserEventSpecifier`: returns the local name of the user-event default import. */
	findImportedUserEventName(): string | undefined {
		const mod = this.importedUserEventLibraryNode;
		if (!mod) {
			if (this.importedCustomModuleNode) {
				return findImportSpecifier('userEvent', this.importedCustomModuleNode)?.local;
			}
			return undefined;
		}
		if (mod.type === 'import') {
			const def = mod.node.descendants(nodeKinds('JS_DEFAULT_IMPORT_SPECIFIER'))[0];
			const local = (def as AnyNode)?.localName as Node | undefined;
			return local ? local.text : undefined;
		}
		const declarator = esParent(mod.node);
		if (!declarator || !VARIABLE_DECLARATOR.has(declarator)) return undefined;
		const id = (declarator as AnyNode).id as Node | undefined;
		return id && BINDING_IDENT.has(id) ? id.text : undefined;
	}
}

/** Upstream `findImportSpecifier`. */
export function findImportSpecifier(name: string, mod: ImportModule): FoundSpecifier | undefined {
	if (mod.type === 'import') {
		const clause = (mod.node as AnyNode).importClause as Node;
		const specs = clause.descendants(
			nodeKinds('JS_NAMED_IMPORT_SPECIFIER', 'JS_SHORTHAND_NAMED_IMPORT_SPECIFIER', 'JS_NAMESPACE_IMPORT_SPECIFIER'),
		);
		for (const s of specs) {
			if (SHORTHAND_IMPORT_SPECIFIER.has(s)) {
				const local = (s.localName as Node | undefined)?.text;
				if (local === name) return { type: 'named', local, imported: local, node: s };
			} else if (NAMED_IMPORT_SPECIFIER.has(s)) {
				const imported = (s.name as Node).text;
				if (imported.startsWith('"') || imported.startsWith("'")) continue; // `import { "a" as b }` has no Identifier
				const local = (s.localName as Node).text;
				if (imported === name || local === name) return { type: 'named', local, imported, node: s };
			}
		}
		const ns = specs.find((s) => NAMESPACE_IMPORT_SPECIFIER.has(s));
		if (ns) {
			return { type: 'namespace', local: (ns as AnyNode).localName.text as string, node: ns };
		}
		return undefined;
	}
	const declarator = esParent(mod.node);
	if (!declarator || !VARIABLE_DECLARATOR.has(declarator)) return undefined;
	const id = (declarator as AnyNode).id as Node;
	if (BINDING_IDENT.has(id)) return { type: 'identifier', local: id.text, node: id };
	if (!OBJECT_BINDING_PATTERN.has(id)) return undefined;
	for (const prop of (id as AnyNode).properties as readonly Node[]) {
		if (OBJECT_BINDING_SHORTHAND.has(prop)) {
			const ident = (prop as AnyNode).identifier as Node | undefined;
			if (ident?.text === name) return { type: 'identifier', local: name, node: ident };
		} else if (OBJECT_BINDING_PROPERTY.has(prop)) {
			const key = (prop as AnyNode).member as Node | undefined;
			if (
				key &&
				key.kind === 'JS_LITERAL_MEMBER_NAME' &&
				key.token('value')?.kind === 'IDENT' &&
				identName(key) === name
			) {
				return { type: 'identifier', local: name, node: key };
			}
		}
	}
	return undefined;
}

export { DEFAULT_IMPORT_SPECIFIER };
