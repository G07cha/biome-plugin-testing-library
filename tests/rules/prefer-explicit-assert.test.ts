import rule from '../../src/rules/prefer-explicit-assert.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'string object key, find query in an array, and matchers that are not identifiers',
			code: "import { screen } from '@testing-library/react';\nfoo({ 'getByText': 1 });\nfoo([findByText]);\nexpect(getByText('a'))['toBeInTheDocument']();\nexpect(getByText('a')).not;\nexpect(getByText('a')).not['toBeNull']();",
			options: [{ assertion: 'toBeInTheDocument' }],
		},
		{
			name: 'script source (require), asserted and assigned queries',
			code: "const { screen } = require('@testing-library/react');\nasync () => {\n  expect(screen.getByText('a')).toBeInTheDocument();\n  const el = await screen.findByText('b');\n}",
		},
		{
			name: 'TS non-null wrapper is not a stand-alone statement (same as upstream)',
			code: "screen.getByText('a')!;",
		},
		{
			name: 'awaited identifier without a call',
			code: 'async () => {\n  await getByText;\n}',
		},
	],
	invalid: [
		{
			name: 'computed identifier matcher (ESTree Identifier property)',
			code: "import { screen } from '@testing-library/react';\nexpect(getByText('a'))[toBeTruthy]();",
			options: [{ assertion: 'toBeInTheDocument' }],
			errors: [
				{
					messageId: 'preferExplicitAssertAssertion',
					data: { assertion: 'toBeInTheDocument' },
					line: 2,
					column: 24,
					endLine: 2,
					endColumn: 34,
				},
			],
		},
		{
			name: 'script source (require)',
			code: "const { screen } = require('@testing-library/react');\nscreen.getByText('a');",
			errors: [
				{
					messageId: 'preferExplicitAssert',
					data: { queryType: 'getBy*' },
					line: 2,
					column: 8,
					endLine: 2,
					endColumn: 17,
				},
			],
		},
		{
			name: 'parenthesised statements',
			code: "async () => {\n  (screen.getByText('a'));\n  await (findByRole('b'));\n}",
			errors: [
				{
					messageId: 'preferExplicitAssert',
					data: { queryType: 'getBy*' },
					line: 2,
					column: 11,
					endLine: 2,
					endColumn: 20,
				},
				{
					messageId: 'preferExplicitAssert',
					data: { queryType: 'findBy*' },
					line: 3,
					column: 10,
					endLine: 3,
					endColumn: 20,
				},
			],
		},
		{
			name: 'optional chaining is reported (upstream skips it because of ESTree ChainExpression)',
			code: "screen?.getByText('a');",
			errors: [
				{
					messageId: 'preferExplicitAssert',
					data: { queryType: 'getBy*' },
					line: 1,
					column: 9,
					endLine: 1,
					endColumn: 18,
				},
			],
		},
		{
			name: 'assertion option with parentheses and optional chaining',
			code: "expect((screen?.getByText('a')))?.not.toBeNull();",
			options: [{ assertion: 'toBeInTheDocument' }],
			errors: [
				{
					messageId: 'preferExplicitAssertAssertion',
					data: { assertion: 'toBeInTheDocument' },
					line: 1,
					column: 35,
					endLine: 1,
					endColumn: 38,
				},
			],
		},
	],
});
