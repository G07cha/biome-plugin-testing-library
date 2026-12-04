import rule from '../../src/rules/prefer-presence-queries.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'expect without a matcher',
			code: "import { screen } from '@testing-library/react';\nexpect(queryByText('a'));\nexpect(getByText('a'));",
		},
		{
			name: 'script source (require), correct queries',
			code: "const { screen } = require('@testing-library/react');\nexpect(screen.getByText('a')).toBeInTheDocument();\nexpect(screen.queryByText('b')).toBeNull();",
		},
		{
			name: 'TS wrapper around the correct query',
			code: "expect(screen.queryByText('a') as HTMLElement | null).not.toBeInTheDocument();",
		},
		{
			name: 'query outside the expect call (in the matcher arguments)',
			code: "expect(element).toBe(screen.queryByText('a'));",
		},
		{
			name: 'quoted object key is not an identifier',
			code: "expect({ 'queryByText': 1 }).toBeInTheDocument();",
		},
	],
	invalid: [
		{
			name: 'script source (require)',
			code: "const { screen } = require('@testing-library/react');\nexpect(screen.queryByText('a')).toBeInTheDocument();",
			errors: [{ messageId: 'wrongPresenceQuery', line: 2, column: 15, endLine: 2, endColumn: 26 }],
			output:
				"const { screen } = require('@testing-library/react');\nexpect(screen.getByText('a')).toBeInTheDocument();",
		},
		{
			name: 'parenthesised expect argument and member object',
			code: "expect(((screen).queryByText('a'))).toBeTruthy();",
			errors: [{ messageId: 'wrongPresenceQuery', line: 1, column: 18, endLine: 1, endColumn: 29 }],
			output: "expect(((screen).getByText('a'))).toBeTruthy();",
		},
		{
			name: 'TS wrappers around the query',
			code: "expect(screen.getByText('a')! as HTMLElement).not.toBeInTheDocument();",
			errors: [{ messageId: 'wrongAbsenceQuery', line: 1, column: 15, endLine: 1, endColumn: 24 }],
			output: "expect(screen.queryByText('a')! as HTMLElement).not.toBeInTheDocument();",
		},
		{
			name: 'optional chaining',
			code: "expect(screen?.getByText('a')).toBeNull();\nexpect(screen.queryByText?.('b'))?.toBeInTheDocument();",
			errors: [
				{ messageId: 'wrongAbsenceQuery', line: 1, column: 16, endLine: 1, endColumn: 25 },
				{ messageId: 'wrongPresenceQuery', line: 2, column: 15, endLine: 2, endColumn: 26 },
			],
			output: "expect(screen?.queryByText('a')).toBeNull();\nexpect(screen.getByText?.('b'))?.toBeInTheDocument();",
		},
		{
			name: 'comments around the replaced identifier are kept',
			code: "expect(screen./* a */ queryByText /* b */('a')).toBeInTheDocument();",
			errors: [{ messageId: 'wrongPresenceQuery', line: 1, column: 23, endLine: 1, endColumn: 34 }],
			output: "expect(screen./* a */ getByText /* b */('a')).toBeInTheDocument();",
		},
		{
			name: 'computed matcher name',
			code: "expect(screen.queryByText('a'))['toBeInTheDocument']();",
			errors: [{ messageId: 'wrongPresenceQuery', line: 1, column: 15, endLine: 1, endColumn: 26 }],
			output: "expect(screen.getByText('a'))['toBeInTheDocument']();",
		},
	],
});
