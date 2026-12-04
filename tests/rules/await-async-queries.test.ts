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

new BiomeRuleTester(rule.name, rule.messages).run('coverage: promises', {
	valid: [
		{
			name: 'call without an identifier chain (IIFE)',
			code: "test('a', () => { (async () => {})(); });",
		},
		{
			name: 'parenthesised optional callee: the ESTree ChainExpression stops the climb to the call (upstream)',
			code: "test('a', () => { (screen?.findByText)('a'); });",
		},
		{
			name: 'returned from the right of && through parentheses',
			code: "function f(x) { return x && (screen.findByText('a')); }",
		},
		{
			name: 'destructured promise: references of the first declared variable',
			code: "test('a', async () => {\n  const [first] = screen.findAllByText('a');\n  await first;\n});",
		},
		{
			name: 'chained then through a computed identifier key',
			code: "const then = 'then';\ntest('a', () => { screen.findByText('a')[then](() => {}); });",
		},
	],
	invalid: [
		{
			name: 'array passed to something other than Promise.all',
			code: "test('a', async () => { foo([screen.findByText('a')]); });",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 1, column: 37, endLine: 1, endColumn: 47 }],
			output: "test('a', async () => { foo([await screen.findByText('a')]); });",
		},
		{
			name: 'empty object pattern declares no variable',
			code: "test('a', async () => { const {} = screen.findByText('a'); });",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 1, column: 43, endLine: 1, endColumn: 53 }],
			output: "test('a', async () => { const {} = await screen.findByText('a'); });",
		},
		{
			name: 'optional call',
			code: "test('a', async () => { screen.findByText?.('a'); });",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 1, column: 32, endLine: 1, endColumn: 42 }],
			output: "test('a', async () => { await screen.findByText?.('a'); });",
		},
		{
			name: 'optional chain used as a computed key',
			code: "test('a', async () => { f()[screen?.findByText('a')]; });",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 1, column: 37, endLine: 1, endColumn: 47 }],
			output: "test('a', async () => { f()[await screen?.findByText('a')]; });",
		},
		{
			name: 'a private `#resolves` member is not the jest matcher',
			code: "class A {\n  #resolves;\n  async m() {\n    expect(screen.findByText('a')).#resolves;\n  }\n}",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 4, column: 19, endLine: 4, endColumn: 29 }],
			output: "class A {\n  #resolves;\n  async m() {\n    expect(await screen.findByText('a')).#resolves;\n  }\n}",
		},
		{
			name: 'indexing the promise does not handle it',
			code: "test('a', async () => { screen.findByText('a')[0]; });",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 1, column: 32, endLine: 1, endColumn: 42 }],
		},
		{
			name: 'optional member access on the promise variable does not handle it',
			code: "test('a', async () => {\n  const p = screen.findByText('a');\n  p?.foo;\n});",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 2, column: 20, endLine: 2, endColumn: 30 }],
		},
		{
			name: 'promise variable reassigned before being handled: no fix (a write cannot be awaited)',
			code: "test('a', async () => {\n  let p = screen.findByText('a');\n  p = null;\n});",
			errors: [{ messageId: QUERY, data: { name: 'findByText' }, line: 2, column: 18, endLine: 2, endColumn: 28 }],
			output: null,
		},
		{
			name: 'wrapper called outside any function: no fix',
			code: "const findWrapper = () => screen.findByText('a');\nfindWrapper();",
			errors: [{ messageId: WRAPPER, data: { name: 'findWrapper' }, line: 2, column: 1, endLine: 2, endColumn: 12 }],
			output: null,
		},
	],
});
