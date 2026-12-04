import rule from '../../src/rules/prefer-query-matchers.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const options = [
	{
		validEntries: [
			{ query: 'get', matcher: 'toBeVisible' },
			{ query: 'query', matcher: 'toBeDisabled' },
		],
	},
];

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'expect without a matcher',
			code: "import { screen } from '@testing-library/react';\nexpect(queryByText('a'));",
			options,
		},
		{
			name: 'script source (require), correct queries',
			code: "const { screen } = require('@testing-library/react');\nexpect(screen.getByText('a')).toBeVisible();\nexpect(screen.queryByText('a')).not.toBeDisabled();",
			options,
		},
		{
			name: 'no configured entries',
			code: "expect(screen.queryByText('a')).toBeVisible();",
		},
	],
	invalid: [
		{
			name: 'script source (require)',
			code: "const { screen } = require('@testing-library/react');\nexpect(screen.queryByText('a')).toBeVisible();",
			options,
			errors: [
				{
					messageId: 'wrongQueryForMatcher',
					data: { query: 'get', matcher: 'toBeVisible' },
					line: 2,
					column: 15,
					endLine: 2,
					endColumn: 26,
				},
			],
		},
		{
			name: 'parentheses, TS wrappers and optional chaining',
			code: "expect((screen?.getByText('a') as HTMLElement)!).not.toBeDisabled();",
			options,
			errors: [
				{
					messageId: 'wrongQueryForMatcher',
					data: { query: 'query', matcher: 'toBeDisabled' },
					line: 1,
					column: 17,
					endLine: 1,
					endColumn: 26,
				},
			],
		},
	],
});
