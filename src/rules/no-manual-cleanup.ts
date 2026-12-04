import {
	BINDING_IDENT,
	DEFAULT_IMPORT_SPECIFIER,
	MEMBER,
	NAMED_IMPORT_SPECIFIER,
	OBJECT_BINDING_PATTERN,
	OBJECT_BINDING_PROPERTY,
	OBJECT_BINDING_SHORTHAND,
	SHORTHAND_IMPORT_SPECIFIER,
	VARIABLE_DECLARATOR,
} from '../cst/kinds';
import { type AnyNode, asIdentifier, esParent, exprOf, identName, type Node } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import { bindingOf } from '../semantic/origin';
import type { ImportModule } from '../testing-library/file-context';

const CLEANUP_LIBRARY_REGEXP = /(@testing-library\/(preact|react|svelte|vue))|@marko\/testing-library/;
const CLEANUP = 'cleanup';
const SPECIFIERS = SHORTHAND_IMPORT_SPECIFIER.union(NAMED_IMPORT_SPECIFIER);

/** The property node of `x.cleanup` / `x[cleanup]` (a member expression) when it is the identifier `cleanup`. */
function cleanupProperty(member: Node): Node | undefined {
	// a `JS_NAME` or a computed identifier (a private name is not an ESTree `Identifier`)
	const id = asIdentifier((member as AnyNode).member as Node);
	return id && identName(id) === CLEANUP ? id : undefined;
}

/** `import { cleanup }` / `import { cleanup as x }` (identifier imported name only; `spec` is one of `SPECIFIERS`). */
function isCleanupImportSpecifier(spec: Node): boolean {
	if (SHORTHAND_IMPORT_SPECIFIER.has(spec)) return (spec as AnyNode).localName?.text === CLEANUP;
	const tok = ((spec as AnyNode).name as Node).token('value');
	return tok?.kind === 'IDENT' && tok.text === CLEANUP;
}

/** `{ cleanup }` / `{ cleanup: x }` / `{ [cleanup]: x }` in a destructuring pattern. */
function isCleanupBindingProperty(prop: Node): boolean {
	if (OBJECT_BINDING_SHORTHAND.has(prop)) return (prop as AnyNode).identifier?.text === CLEANUP;
	if (!OBJECT_BINDING_PROPERTY.has(prop)) return false; // rest element
	const key = (prop as AnyNode).member as Node;
	if (key.kind === 'JS_COMPUTED_MEMBER_NAME') {
		const id = asIdentifier((key as AnyNode).expression);
		return !!id && identName(id) === CLEANUP;
	}
	// JS_LITERAL_MEMBER_NAME: identifier, string or number
	return key.token('value')?.kind === 'IDENT' && identName(key) === CLEANUP;
}

export default defineTestingLibraryRule({
	name: 'no-manual-cleanup',
	biomeName: 'noManualCleanup',
	description: 'Disallow the use of `cleanup`',
	recommended: {
		dom: false,
		angular: false,
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: false,
	},
	notes: [
		'`const [x] = require(…)` binds an element of the module rather than the module itself, so `x.cleanup` is not reported (upstream reports it).',
	],
	messages: {
		noManualCleanup: "`cleanup` is performed automatically by your test runner, you don't need manual cleanups.",
	},
	schema: [],
	defaultOptions: [],
	visit: [],
	create(context) {
		const { file, model } = context;

		/** `binding` is a declared identifier (default import local name, or require declarator id). */
		const reportReferences = (binding: Node) => {
			for (const ref of bindingOf(model, binding)!.allReferences()) {
				const usage = esParent(exprOf(ref.syntax() as Node))!;
				if (!MEMBER.has(usage)) continue;
				const prop = cleanupProperty(usage);
				if (prop) context.report({ node: prop, messageId: 'noManualCleanup' });
			}
		};

		const reportCandidateModule = (mod: ImportModule) => {
			if (mod.type === 'import') {
				const clause = (mod.node as AnyNode).importClause as Node;
				// case: import utils from 'testing-library-module'
				const def = clause.children().find((c) => DEFAULT_IMPORT_SPECIFIER.has(c));
				if (def) reportReferences((def as AnyNode).localName);
				// case: import { cleanup } from 'testing-library-module'
				const specs = clause.descendants(SPECIFIERS);
				const spec = specs.find(isCleanupImportSpecifier);
				if (spec) context.report({ node: spec, messageId: 'noManualCleanup' });
				return;
			}
			const declarator = esParent(mod.node)!;
			if (!VARIABLE_DECLARATOR.has(declarator)) return;
			const id = (declarator as AnyNode).id as Node;
			if (OBJECT_BINDING_PATTERN.has(id)) {
				// case: const { cleanup } = require('testing-library-module')
				const props = (id as AnyNode).properties as readonly Node[];
				const prop = props.find(isCleanupBindingProperty);
				if (prop) context.report({ node: prop, messageId: 'noManualCleanup' });
			} else if (BINDING_IDENT.has(id)) {
				// case: const utils = require('testing-library-module')
				reportReferences(id);
			}
			// An array pattern (`const [x] = require(…)`) doesn't bind the module: upstream reports `x.cleanup` anyway.
		};

		for (const mod of file.importedTestingLibraryNodes) {
			if (mod.source?.match(CLEANUP_LIBRARY_REGEXP)) reportCandidateModule(mod);
		}
		if (file.importedCustomModuleNode) reportCandidateModule(file.importedCustomModuleNode);
		return undefined;
	},
});
