// Port of upstream's tests/fake-rule.ts: exercises the Detector helpers so the 105
// upstream detection cases pin their semantics (Phase 2). Internal: not exported or documented.

import { CALL, IMPORT, MEMBER } from '../../cst/kinds';
import { asIdentifier, identName, type Node } from '../../cst/nav';
import { nodeKinds } from '../../runtime/api';
import { defineTestingLibraryRule } from '../../runtime/define';

const IDENTIFIERS = nodeKinds(
	'JS_REFERENCE_IDENTIFIER',
	'JS_NAME',
	'JS_IDENTIFIER_BINDING',
	'JS_IDENTIFIER_ASSIGNMENT',
	'JS_LITERAL_MEMBER_NAME',
);

export default defineTestingLibraryRule({
	name: 'fake-rule',
	biomeName: 'fakeRule',
	internal: true,
	description: 'Fake rule to test rule maker and detection helpers',
	recommended: { dom: false, angular: false, react: false, vue: false, svelte: false, marko: false },
	messages: {
		fakeError: 'fake error reported',
		renderError: 'some error related to render util reported',
		asyncUtilError: 'some error related to {{ utilName }} async util reported',
		getByError: 'some error related to getBy reported',
		queryByError: 'some error related to queryBy reported',
		findByError: 'some error related to findBy reported',
		customQueryError: 'some error related to a customQuery reported',
		userEventError: 'some error related to userEvent reported',
		presenceAssertError: 'some error related to presence assert reported',
		absenceAssertError: 'some error related to absence assert reported',
	},
	schema: [],
	defaultOptions: [],
	visit: [
		'JS_MODULE',
		'JS_SCRIPT',
		'JS_REFERENCE_IDENTIFIER',
		'JS_NAME',
		'JS_IDENTIFIER_BINDING',
		'JS_IDENTIFIER_ASSIGNMENT',
		'JS_LITERAL_MEMBER_NAME',
		'JS_STATIC_MEMBER_EXPRESSION',
		'JS_COMPUTED_MEMBER_EXPRESSION',
		'JS_IMPORT',
	],
	create: ({ detector, file, report }) => {
		const reportIdentifier = (node: Node) => {
			if (detector.isRenderUtil(node)) return report({ node, messageId: 'renderError' });
			if (detector.isAsyncUtil(node)) {
				return report({ node, messageId: 'asyncUtilError', data: { utilName: identName(node) } });
			}
			if (detector.isUserEventMethod(node)) return report({ node, messageId: 'userEventError' });
			if (detector.isCustomQuery(node)) return report({ node, messageId: 'customQueryError' });
			if (detector.isGetQueryVariant(node)) return report({ node, messageId: 'getByError' });
			if (detector.isQueryQueryVariant(node)) return report({ node, messageId: 'queryByError' });
			if (detector.isFindQueryVariant(node)) return report({ node, messageId: 'findByError' });
			return undefined;
		};

		return (node) => {
			if (node.kind === 'JS_MODULE' || node.kind === 'JS_SCRIPT') {
				// upstream reports this on Program:exit
				const custom = file.importedCustomModuleNode;
				if (custom && file.getCustomModuleImportName() === 'custom-module-forced-report') {
					report({ node: custom.node, messageId: 'fakeError' });
				}
				return;
			}
			if (IDENTIFIERS.has(node)) {
				if (!asIdentifier(node)) return; // e.g. a string-literal member name
				// ESTree selector `CallExpression Identifier`
				if (!node.ancestors().some((a) => CALL.has(a))) return;
				reportIdentifier(node);
				return;
			}
			if (MEMBER.has(node)) {
				if (detector.isPresenceAssert(node)) return report({ node, messageId: 'presenceAssertError' });
				if (detector.isAbsenceAssert(node)) return report({ node, messageId: 'absenceAssertError' });
				return;
			}
			if (IMPORT.has(node) && node.text.includes("'report-me'")) {
				report({ node, messageId: 'fakeError' });
			}
		};
	},
});
