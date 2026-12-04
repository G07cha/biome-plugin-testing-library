// The 105 upstream detection-helper cases (Phase 2 exit criterion).
import rule from '../../src/rules/internal/fake-rule.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule('fake-rule');

const utilsModule = { 'testing-library/utils-module': 'test-utils' };

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{ name: 'string-literal member name', code: "foo({ 'getByText': 1 })" },
		{
			name: 'user-event required without a declarator',
			code: "require('@testing-library/user-event');\nuserEvent.click(el);",
			settings: utilsModule,
		},
		{
			name: 'custom module required without a declarator',
			code: "require('test-utils');\nuserEvent.click(el);",
			settings: utilsModule,
		},
		{
			name: 'custom module required into an array pattern',
			code: "const [userEvent] = require('test-utils');\nuserEvent.click(el);",
			settings: utilsModule,
		},
		{
			name: 'custom module destructured without a userEvent identifier key',
			code: "const { 'userEvent': a, [k]: b, other: c, ...rest } = require('test-utils');\nuserEvent.click(el);",
			settings: utilsModule,
		},
	],
	invalid: [
		{
			name: 'string-named import specifiers are skipped',
			code: "import { 'foo' as bar, userEvent as ue } from 'test-utils';\nue.click(el);",
			settings: utilsModule,
			errors: [{ messageId: 'userEventError', line: 2, column: 4 }],
		},
		{
			// upstream findImportSpecifier returns the key name for require destructuring
			name: 'custom module destructured with a renamed userEvent key',
			code: "const { userEvent: ue } = require('test-utils');\nue.click(el);\nuserEvent.click(el);",
			settings: utilsModule,
			errors: [{ messageId: 'userEventError', line: 3, column: 11 }],
		},
	],
});
