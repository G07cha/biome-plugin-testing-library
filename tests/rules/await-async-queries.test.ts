import rule from '../../src/rules/await-async-queries.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const QUERY = 'awaitAsyncQuery';
const WRAPPER = 'asyncQueryWrapper';

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'script source (require)',
			filename: 'MyComponent.test.cjs',
			code: "const { screen } = require('@testing-library/react');\ntest('a', async () => { await screen.findByText('a'); });",
		},
		{
			name: 'parenthesised awaited query',
			code: "test('a', async () => { await (screen.findByText('a')); });",
		},
		{
			name: 'promise variable awaited through parentheses',
			code: "test('a', async () => {\n  const p = (findByText('a'));\n  await (p);\n});",
		},
		{
			name: 'shadowed wrapper name (parameter) is not a wrapper',
			code: "const queryWrapper = () => screen.findByText('a');\nfunction f(queryWrapper) { queryWrapper(); }",
		},
		{
			name: 'unrelated function sharing a wrapper name in another scope',
			code: "function a() { const wrap = () => screen.findByText('a'); return wrap; }\nfunction b() { const wrap = () => 1; wrap(); }",
		},
	],
	invalid: [
		{
			name: 'script source (require), unhandled',
			filename: 'MyComponent.test.cjs',
			code: "const { screen } = require('@testing-library/react');\ntest('a', () => { screen.findByText('a'); });",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 2, column: 26, endLine: 2, endColumn: 36 }],
			output:
				"const { screen } = require('@testing-library/react');\ntest('a', () => { await screen.findByText('a'); });",
		},
		{
			name: 'TS wrapper hides an await (like upstream: TSAsExpression is not a handling parent)',
			code: "test('a', async () => { await (screen.findByText('a') as Promise<HTMLElement>); });",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 1, column: 39, endLine: 1, endColumn: 49 }],
			output: "test('a', async () => { await (await screen.findByText('a') as Promise<HTMLElement>); });",
		},
		{
			name: 'optional chain in a declarator is not tracked as a promise variable (ESTree ChainExpression)',
			code: "test('a', async () => {\n  const p = screen?.findByText('a');\n  await p;\n});",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 2, column: 21, endLine: 2, endColumn: 31 }],
			output: "test('a', async () => {\n  const p = await screen?.findByText('a');\n  await p;\n});",
		},
		{
			name: 'comment before the fixed query is kept',
			code: "test('a', async () => {\n  // keep me\n  screen.findByText('a');\n});",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 3, column: 10, endLine: 3, endColumn: 20 }],
			output: "test('a', async () => {\n  // keep me\n  await screen.findByText('a');\n});",
		},
		{
			name: 'every promise variable reference gets awaited',
			code: "test('a', async () => {\n  const p = findByText('a');\n  expect(p).toBeDefined();\n  use(p);\n});",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 2, column: 13, endLine: 2, endColumn: 23 }],
			output:
				"test('a', async () => {\n  const p = findByText('a');\n  expect(await p).toBeDefined();\n  use(await p);\n});",
		},
		{
			name: 'wrapper declared after its use (hoisted function declaration)',
			code: "test('a', () => {\n  queryWrapper();\n});\nfunction queryWrapper() {\n  return screen.findByText('a');\n}",
			errors: [{ messageId: WRAPPER, data: { name: 'queryWrapper' }, line: 2, column: 3, endLine: 2, endColumn: 15 }],
			output:
				"test('a', async () => {\n  await queryWrapper();\n});\nfunction queryWrapper() {\n  return screen.findByText('a');\n}",
		},
		{
			name: 'wrapper reached through an alias',
			code: "const queryWrapper = () => screen.findByText('a');\nconst alias = queryWrapper;\ntest('a', () => {\n  alias();\n});",
			errors: [{ messageId: WRAPPER, data: { name: 'alias' }, line: 4, column: 3, endLine: 4, endColumn: 8 }],
			output:
				"const queryWrapper = () => screen.findByText('a');\nconst alias = queryWrapper;\ntest('a', async () => {\n  await alias();\n});",
		},
		{
			name: 'object method wrapper called from a class method',
			code: "const selectors = { username() { return screen.findByRole('textbox'); } };\nclass Page {\n  fill() {\n    selectors.username();\n  }\n}",
			errors: [{ messageId: WRAPPER, data: { name: 'username' }, line: 4, column: 15, endLine: 4, endColumn: 23 }],
			output:
				"const selectors = { username() { return screen.findByRole('textbox'); } };\nclass Page {\n  async fill() {\n    await selectors.username();\n  }\n}",
		},
	],
});
