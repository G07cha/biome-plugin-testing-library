import rule from '../../src/rules/no-test-id-queries.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const error = (line: number, column: number, endLine: number, endColumn: number) => ({
	messageId: 'noTestIdQueries',
	line,
	column,
	endLine,
	endColumn,
});

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{ name: 'callee without a name', code: '(a || b)();' },
		{ name: 'other query', code: "screen.getByText('a');" },
		{ name: 'computed string key (no ESTree `name`)', code: "screen['getByTestId']('a');" },
		{ name: 'TS-wrapped callee (no ESTree `name`)', code: "(getByTestId as any)('a');" },
		{ name: 'not a call', code: 'const q = screen.getByTestId;' },
	],
	invalid: [
		{
			name: 'private name (ESTree PrivateIdentifier name)',
			code: 'class A { #getByTestId() {} m() { this.#getByTestId(); } }',
			errors: [error(1, 35, 1, 54)],
		},
		{
			name: 'script source (require)',
			code: "const { screen } = require('@testing-library/react');\nscreen.getByTestId('a');",
			errors: [error(2, 1, 2, 24)],
		},
		{
			name: 'parenthesised callee',
			code: "(getByTestId)('a');",
			errors: [error(1, 1, 1, 19)],
		},
		{
			name: 'optional chaining',
			code: "screen?.queryAllByTestId?.('a');",
			errors: [error(1, 1, 1, 32)],
		},
		{
			name: 'TS-wrapped object',
			code: "(screen as any).findByTestId('a');",
			errors: [error(1, 1, 1, 34)],
		},
		{
			name: 'computed identifier key',
			code: "screen[findAllByTestId]('a');",
			errors: [error(1, 1, 1, 29)],
		},
		{
			name: 'multi-line call with comments',
			code: "screen.getAllByTestId(\n  // the id\n  'a',\n);",
			errors: [error(1, 1, 4, 2)],
		},
	],
});
