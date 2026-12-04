import rule from '../../src/rules/await-async-events.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const EVENT = 'awaitAsyncEvent';
const WRAPPER = 'awaitAsyncEventWrapper';
const FIRE = [{ eventModule: 'fireEvent' }];

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'script source (require), awaited',
			filename: 'MyComponent.test.cjs',
			code: "const userEvent = require('@testing-library/user-event');\ntest('a', async () => { await userEvent.click(el); });",
		},
		{
			name: 'parenthesised awaited event',
			code: "import userEvent from '@testing-library/user-event';\ntest('a', async () => { await (userEvent.click(el)); });",
		},
		{
			name: 'optional call awaited',
			code: "import userEvent from '@testing-library/user-event';\ntest('a', async () => { await userEvent?.click(el); });",
		},
		{
			name: 'shadowed user-event instance (parameter) is not an instance',
			code: "import userEvent from '@testing-library/user-event';\nconst user = userEvent.setup();\nfunction f(user) { user.click(el); }",
		},
		{
			name: 'shadowed wrapper name (parameter) is not a wrapper',
			options: FIRE,
			code: "import { fireEvent } from '@testing-library/vue';\nfunction trigger() { return fireEvent.click(el); }\ntest('a', () => { [1].map((trigger) => trigger()); });",
		},
	],
	invalid: [
		{
			name: 'script source (require), unhandled',
			filename: 'MyComponent.test.cjs',
			code: "const userEvent = require('@testing-library/user-event');\ntest('a', () => { userEvent.click(el); });",
			errors: [{ messageId: EVENT, data: { name: 'click' }, line: 2, column: 19, endLine: 2, endColumn: 34 }],
			output:
				"const userEvent = require('@testing-library/user-event');\ntest('a', async () => { await userEvent.click(el); });",
		},
		{
			name: 'optional call reports the callee without the call',
			code: "import userEvent from '@testing-library/user-event';\ntest('a', () => { userEvent?.click(el); });",
			errors: [{ messageId: EVENT, data: { name: 'click' }, line: 2, column: 19, endLine: 2, endColumn: 35 }],
			output:
				"import userEvent from '@testing-library/user-event';\ntest('a', async () => { await userEvent?.click(el); });",
		},
		{
			name: 'TS wrapper does not handle the promise (like upstream)',
			code: "import userEvent from '@testing-library/user-event';\ntest('a', async () => { await (userEvent.click(el) as Promise<void>); });",
			errors: [{ messageId: EVENT, data: { name: 'click' }, line: 2, column: 32, endLine: 2, endColumn: 47 }],
			output:
				"import userEvent from '@testing-library/user-event';\ntest('a', async () => { await (await userEvent.click(el) as Promise<void>); });",
		},
		{
			name: 'promise variable references are reported (by variable name) without a fix',
			code: "import userEvent from '@testing-library/user-event';\ntest('a', () => {\n  const p = userEvent.click(el);\n  use(p);\n});",
			errors: [{ messageId: EVENT, data: { name: 'p' }, line: 3, column: 13, endLine: 3, endColumn: 28 }],
			output: null,
		},
		{
			name: 'user-event instance declared after the function using it',
			code: "import userEvent from '@testing-library/user-event';\nfunction run() {\n  user.click(el);\n}\nconst user = userEvent.setup();",
			errors: [{ messageId: EVENT, data: { name: 'click' }, line: 3, column: 3, endLine: 3, endColumn: 13 }],
			output:
				"import userEvent from '@testing-library/user-event';\nasync function run() {\n  await user.click(el);\n}\nconst user = userEvent.setup();",
		},
		{
			name: 'user-event instance destructured from a setup function declared later',
			code: "import userEvent from '@testing-library/user-event';\ntest('a', async () => {\n  const { user } = customSetup();\n  user.click(el);\n});\nfunction customSetup() {\n  return { user: userEvent.setup() };\n}",
			errors: [{ messageId: EVENT, data: { name: 'click' }, line: 4, column: 3, endLine: 4, endColumn: 13 }],
			output:
				"import userEvent from '@testing-library/user-event';\ntest('a', async () => {\n  const { user } = customSetup();\n  await user.click(el);\n});\nfunction customSetup() {\n  return { user: userEvent.setup() };\n}",
		},
		{
			name: 'wrapper declared after its use (hoisted function declaration)',
			options: FIRE,
			code: "import { fireEvent } from '@testing-library/vue';\ntest('a', () => {\n  trigger();\n});\nfunction trigger() {\n  return fireEvent.click(el);\n}",
			errors: [{ messageId: WRAPPER, data: { name: 'trigger' }, line: 3, column: 3, endLine: 3, endColumn: 10 }],
			output:
				"import { fireEvent } from '@testing-library/vue';\ntest('a', async () => {\n  await trigger();\n});\nfunction trigger() {\n  return fireEvent.click(el);\n}",
		},
		{
			name: 'wrapper called as an object property gets await before the member',
			options: FIRE,
			code: "import { fireEvent } from '@testing-library/vue';\nconst actions = { trigger: () => fireEvent.click(el) };\ntest('a', () => {\n  actions.trigger();\n});",
			errors: [{ messageId: WRAPPER, data: { name: 'trigger' }, line: 4, column: 3, endLine: 4, endColumn: 18 }],
			output:
				"import { fireEvent } from '@testing-library/vue';\nconst actions = { trigger: () => fireEvent.click(el) };\ntest('a', async () => {\n  await actions.trigger();\n});",
		},
		{
			name: 'comment between await target and function is kept',
			code: "import userEvent from '@testing-library/user-event';\ntest('a', function () {\n  /* keep */ userEvent.type(el, 'a');\n});",
			errors: [{ messageId: EVENT, data: { name: 'type' }, line: 3, column: 14, endLine: 3, endColumn: 28 }],
			output:
				"import userEvent from '@testing-library/user-event';\ntest('a', async function () {\n  /* keep */ await userEvent.type(el, 'a');\n});",
		},
	],
});
