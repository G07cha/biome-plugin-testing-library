import { type AnyNode, callArgs, type Node } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';

const DOM_TESTING_LIBRARY_MODULES = ['dom-testing-library', '@testing-library/dom'];

const CORRECT_MODULE_NAME_BY_FRAMEWORK: Record<string, string> = {
	angular: '@testing-library/angular', // ATL is *always* called `@testing-library/angular`
	marko: '@marko/testing-library', // Marko TL is called `@marko/testing-library`
};

function correctModuleName(moduleName: string, framework: string): string {
	return Object.hasOwn(CORRECT_MODULE_NAME_BY_FRAMEWORK, framework)
		? (CORRECT_MODULE_NAME_BY_FRAMEWORK[framework] as string)
		: moduleName.replace('dom', framework);
}

export default defineTestingLibraryRule({
	name: 'no-dom-import',
	biomeName: 'noDomImport',
	description: 'Disallow importing from DOM Testing Library',
	recommended: {
		dom: false,
		angular: ['error', 'angular'],
		react: ['error', 'react'],
		vue: ['error', 'vue'],
		svelte: ['error', 'svelte'],
		marko: ['error', 'marko'],
	},
	messages: {
		noDomImport:
			'import from DOM Testing Library is restricted, import from corresponding Testing Library framework instead',
		noDomImportFramework: 'import from DOM Testing Library is restricted, import from {{module}} instead',
	},
	fixable: true,
	schema: [
		{
			type: 'string',
		},
	],
	defaultOptions: [''],
	visit: [],
	create: ({ file, options: [framework], report }) => {
		// Upstream reports on `Program:exit`; the import list is known up front here.
		for (const mod of file.importedTestingLibraryNodes) {
			const moduleName = DOM_TESTING_LIBRARY_MODULES.find((m) => m === mod.source);
			if (!moduleName) continue;
			if (!framework) {
				report({ node: mod.node, messageId: 'noDomImport' });
				continue;
			}
			const correct = correctModuleName(moduleName, framework);
			// the module source matched, so the import has a source / the require call an argument
			const sourceNode = (
				mod.type === 'import' ? (mod.node as AnyNode).importClause.source : callArgs(mod.node)[0]
			) as Node;
			report({
				node: mod.node,
				messageId: 'noDomImportFramework',
				data: { module: correct },
				fix: (fixer) => fixer.replaceText(sourceNode, sourceNode.text.replace(moduleName, correct)),
			});
		}
		return undefined;
	},
});
