import rule from '../../src/rules/no-await-sync-queries.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'script source (require)',
			code: "const { screen } = require('@testing-library/react');\nscreen.getByText('a');",
		},
		{
			name: 'TS wrapper around a find query',
			code: "async () => { await (screen.findByText('a') as Promise<HTMLElement>); }",
		},
	],
	invalid: [
		{
			name: 'parenthesised sync query',
			code: "async () => {\n  await (screen.getByText('a'));\n}",
			errors: [
				{ messageId: 'noAwaitSyncQuery', data: { name: 'getByText' }, line: 2, column: 17, endLine: 2, endColumn: 26 },
			],
			output: "async () => {\n  (screen.getByText('a'));\n}",
		},
		{
			name: 'optional chaining (ESTree ChainExpression is transparent here)',
			code: "async () => {\n  await screen?.getByText('a');\n}",
			errors: [
				{ messageId: 'noAwaitSyncQuery', data: { name: 'getByText' }, line: 2, column: 17, endLine: 2, endColumn: 26 },
			],
			output: "async () => {\n  screen?.getByText('a');\n}",
		},
		{
			name: 'comment before await is kept',
			code: "async () => {\n  // keep me\n  await getByText('a');\n}",
			errors: [
				{ messageId: 'noAwaitSyncQuery', data: { name: 'getByText' }, line: 3, column: 9, endLine: 3, endColumn: 18 },
			],
			output: "async () => {\n  // keep me\n  getByText('a');\n}",
		},
		{
			name: 'TSX file with JSX',
			code: "async () => {\n  render(<App />);\n  await screen.queryByRole('button');\n}",
			errors: [
				{
					messageId: 'noAwaitSyncQuery',
					data: { name: 'queryByRole' },
					line: 3,
					column: 16,
					endLine: 3,
					endColumn: 27,
				},
			],
			output: "async () => {\n  render(<App />);\n  screen.queryByRole('button');\n}",
		},
	],
});
