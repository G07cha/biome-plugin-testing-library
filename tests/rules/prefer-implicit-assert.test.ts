import rule from '../../src/rules/prefer-implicit-assert.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'string object key, query not called, expect without a matcher or with a string matcher',
			code: "import { screen } from '@testing-library/react';\nfoo({ 'getByText': 1 });\nfoo(() => { const q = getByText; });\nexpect(getByText('a'));\nexpect(getByText('a'))['toBeInTheDocument']();",
		},
		{
			name: 'TS wrapper between the query call and expect (same as upstream)',
			code: "expect(screen.getByText('a') as HTMLElement).toBeInTheDocument();",
		},
		{
			name: 'absence assert',
			code: "const { screen } = require('@testing-library/react');\nexpect(screen.getByText('a')).not.toBeInTheDocument();",
		},
	],
	invalid: [
		{
			name: 'script source (require)',
			code: "const { screen } = require('@testing-library/react');\nexpect(screen.getByText('a')).toBeInTheDocument();",
			errors: [
				{
					messageId: 'preferImplicitAssert',
					data: { queryType: 'getBy*' },
					line: 2,
					column: 8,
					endLine: 2,
					endColumn: 24,
				},
			],
		},
		{
			name: 'parenthesised query and awaited find query',
			code: "async () => {\n  expect((getByText('a'))).not.toBeNull();\n  expect(await ((screen).findByRole('b'))).toBeTruthy();\n}",
			errors: [
				{
					messageId: 'preferImplicitAssert',
					data: { queryType: 'getBy*' },
					line: 2,
					column: 11,
					endLine: 2,
					endColumn: 20,
				},
				{
					messageId: 'preferImplicitAssert',
					data: { queryType: 'findBy*' },
					line: 3,
					column: 17,
					endLine: 3,
					endColumn: 36,
				},
			],
		},
		{
			name: 'optional chaining is reported (upstream skips it because of ESTree ChainExpression)',
			code: "expect(screen?.getByText('a')).toBeInTheDocument();",
			errors: [
				{
					messageId: 'preferImplicitAssert',
					data: { queryType: 'getBy*' },
					line: 1,
					column: 8,
					endLine: 1,
					endColumn: 25,
				},
			],
		},
	],
});
