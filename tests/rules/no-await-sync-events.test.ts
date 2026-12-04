import rule from '../../src/rules/no-await-sync-events.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const ID = 'noAwaitSyncEvents';
const USER_EVENT = [{ eventModules: ['user-event'] }];
const UE = "import userEvent from '@testing-library/user-event';\n";

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'update expressions and non-literal assignments leave the declared delay (like upstream)',
			code: `${UE}async () => {\n  let delay = 5;\n  delay++;\n  await userEvent.type(el, 'a', { delay });\n};\nasync () => {\n  let delay = 5;\n  delay = compute();\n  await userEvent.type(el, 'a', { delay });\n};`,
			options: USER_EVENT,
		},
		{
			name: 'TS-wrapped awaited call (upstream await argument is the TS node)',
			code: "import { fireEvent } from '@testing-library/react';\nasync () => { await (fireEvent.click(el) as any); };",
		},
		{
			name: 'delay variable resolved through its binding despite later unrelated declarations',
			code: `${UE}async () => {\n  const delay = 10;\n  const other = true;\n  await userEvent.type(el, 'a', { delay });\n};`,
			options: USER_EVENT,
		},
		{
			name: 'delay given through a differently named variable',
			code: `${UE}async () => {\n  const ms = 5;\n  await userEvent.keyboard('a', { delay: ms });\n};`,
			options: USER_EVENT,
		},
		{
			name: 'delay declared with a parenthesised literal',
			code: `${UE}async () => {\n  await userEvent.type(el, 'a', ({ delay: (5) }));\n};`,
			options: USER_EVENT,
		},
		{
			name: 'delay re-assigned to a positive literal before the call',
			code: `${UE}let delay = 0;\nasync () => {\n  delay = 15;\n  await userEvent.type(el, 'a', { delay });\n};`,
			options: USER_EVENT,
		},
	],
	invalid: [
		{
			name: 'spread options, undeclared or parameter delay, method delay',
			code: `${UE}async () => {\n  await userEvent.type(el, 'a', { ...opts });\n  await userEvent.type(el, 'a', { delay: undeclaredDelay });\n  await userEvent.type(el, 'a', { delay() {} });\n  await (a || b)();\n};\nasync (delay) => {\n  await userEvent.type(el, 'a', { delay });\n};`,
			options: USER_EVENT,
			errors: [
				{ messageId: ID, data: { name: 'userEvent.type' }, line: 3, column: 9, endLine: 3, endColumn: 45 },
				{ messageId: ID, data: { name: 'userEvent.type' }, line: 4, column: 9, endLine: 4, endColumn: 60 },
				{ messageId: ID, data: { name: 'userEvent.type' }, line: 5, column: 9, endLine: 5, endColumn: 48 },
				{ messageId: ID, data: { name: 'userEvent.type' }, line: 9, column: 9, endLine: 9, endColumn: 43 },
			],
		},
		{
			name: 'script source (require) in a .cjs file',
			filename: 'MyComponent.test.cjs',
			code: "const { fireEvent } = require('@testing-library/react');\nasync () => { await fireEvent.click(el); };",
			errors: [{ messageId: ID, data: { name: 'fireEvent.click' }, line: 2, column: 21, endLine: 2, endColumn: 40 }],
		},
		{
			name: 'parenthesised awaited call reports the inner call',
			code: "import { fireEvent } from '@testing-library/react';\nasync () => { await (fireEvent.click(el)); };",
			errors: [{ messageId: ID, data: { name: 'fireEvent.click' }, line: 2, column: 22, endLine: 2, endColumn: 41 }],
		},
		{
			name: 'optional chaining',
			code: "import { fireEvent } from '@testing-library/react';\nasync () => { await fireEvent?.click(el); };",
			errors: [{ messageId: ID, data: { name: 'fireEvent.click' }, line: 2, column: 21, endLine: 2, endColumn: 41 }],
		},
		{
			name: 'shadowed delay variable with a zero value',
			code: `${UE}const delay = 10;\nasync () => {\n  const delay = 0;\n  await userEvent.type(el, 'a', { delay });\n};`,
			options: USER_EVENT,
			errors: [{ messageId: ID, data: { name: 'userEvent.type' }, line: 5, column: 9, endLine: 5, endColumn: 43 }],
		},
		{
			name: 'delay assigned only after the call',
			code: `${UE}let delay = 0;\nasync () => {\n  await userEvent.type(el, 'a', { delay });\n};\ndelay = 10;`,
			options: USER_EVENT,
			errors: [{ messageId: ID, data: { name: 'userEvent.type' }, line: 4, column: 9, endLine: 4, endColumn: 43 }],
		},
		{
			name: 'delay variable with a non-literal value',
			code: `${UE}async () => {\n  const delay = getDelay();\n  await userEvent.type(el, 'a', { delay });\n};`,
			options: USER_EVENT,
			errors: [{ messageId: ID, data: { name: 'userEvent.type' }, line: 4, column: 9, endLine: 4, endColumn: 43 }],
		},
	],
});
