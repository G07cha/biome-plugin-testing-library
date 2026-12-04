import rule from '../../src/rules/await-async-utils.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const UTIL = 'awaitAsyncUtil';
const WRAPPER = 'asyncUtilWrapper';

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'script source (require), awaited',
			filename: 'MyComponent.test.cjs',
			code: "const { waitFor } = require('@testing-library/react');\ntest('a', async () => { await waitFor(() => {}); });",
		},
		{
			name: 'parenthesised awaited util',
			code: "import { waitFor } from '@testing-library/react';\ntest('a', async () => { await (waitFor(() => {})); });",
		},
		{
			name: 'returned from a logical expression',
			code: "import { waitFor } from '@testing-library/react';\nfunction f(x) { return x || waitFor(() => {}); }",
		},
		{
			name: 'shadowed wrapper name (parameter) is not a wrapper',
			code: "import { waitFor } from '@testing-library/react';\nconst waitForThing = () => waitFor(() => {});\nfunction f(waitForThing) { waitForThing(); }",
		},
		{
			name: 'non-TL util with aggressive reporting off (namespace import from another module)',
			settings: { 'testing-library/utils-module': 'test-utils' },
			code: "import * as other from 'other';\ntest('a', () => { other.waitFor(); });",
		},
	],
	invalid: [
		{
			name: 'script source (require), unhandled',
			filename: 'MyComponent.test.cjs',
			code: "const { waitFor } = require('@testing-library/react');\ntest('a', () => { waitFor(() => {}); });",
			errors: [{ messageId: UTIL, data: { name: 'waitFor' }, line: 2, column: 19, endLine: 2, endColumn: 26 }],
			output:
				"const { waitFor } = require('@testing-library/react');\ntest('a', async () => { await waitFor(() => {}); });",
		},
		{
			name: 'optional call of a namespace util',
			code: "import * as tl from '@testing-library/react';\ntest('a', () => { tl?.waitFor(() => {}); });",
			errors: [{ messageId: UTIL, data: { name: 'waitFor' }, line: 2, column: 23, endLine: 2, endColumn: 30 }],
			output: "import * as tl from '@testing-library/react';\ntest('a', async () => { await tl?.waitFor(() => {}); });",
		},
		{
			name: 'comment inside the fixed function is kept',
			code: "import { waitFor } from '@testing-library/react';\ntest('a', /* keep */ () => {\n  // keep me too\n  waitFor(() => {});\n});",
			errors: [{ messageId: UTIL, data: { name: 'waitFor' }, line: 4, column: 3, endLine: 4, endColumn: 10 }],
			output:
				"import { waitFor } from '@testing-library/react';\ntest('a', /* keep */ async () => {\n  // keep me too\n  await waitFor(() => {});\n});",
		},
		{
			name: 'wrapper declared after its use (hoisted function declaration)',
			code: "import { waitFor } from '@testing-library/react';\ntest('a', () => {\n  waitForThing();\n});\nfunction waitForThing() {\n  return waitFor(() => {});\n}",
			errors: [{ messageId: WRAPPER, data: { name: 'waitForThing' }, line: 3, column: 3, endLine: 3, endColumn: 15 }],
			output:
				"import { waitFor } from '@testing-library/react';\ntest('a', async () => {\n  await waitForThing();\n});\nfunction waitForThing() {\n  return waitFor(() => {});\n}",
		},
		{
			name: 'wrapper returned by a setup function and destructured with a default-free alias',
			code: "import { waitFor } from '@testing-library/react';\nconst setup = () => ({ waitForThing: () => waitFor(() => {}) });\ntest('a', () => {\n  const { waitForThing: w } = setup();\n  w();\n});",
			errors: [{ messageId: WRAPPER, data: { name: 'w' }, line: 5, column: 3, endLine: 5, endColumn: 4 }],
			output:
				"import { waitFor } from '@testing-library/react';\nconst setup = () => ({ waitForThing: () => waitFor(() => {}) });\ntest('a', async () => {\n  const { waitForThing: w } = setup();\n  await w();\n});",
		},
		{
			name: 'generator method gets async before the star',
			code: "import { waitFor } from '@testing-library/react';\nconst o = {\n  *run() {\n    waitFor(() => {});\n  },\n};",
			errors: [{ messageId: UTIL, data: { name: 'waitFor' }, line: 4, column: 5, endLine: 4, endColumn: 12 }],
			output:
				"import { waitFor } from '@testing-library/react';\nconst o = {\n  async *run() {\n    await waitFor(() => {});\n  },\n};",
		},
	],
});

const WAIT_FOR = "import { waitFor } from '@testing-library/react';\n";

new BiomeRuleTester(rule.name, rule.messages).run('coverage: promises', {
	valid: [
		{
			name: 'parenthesised optional callee: the ESTree ChainExpression stops the climb to the call (upstream)',
			code: "import * as tl from '@testing-library/react';\ntest('a', () => { (tl?.waitFor)(() => {}); });",
		},
		{
			name: 'getter returning an async util is not resolved as a callable property',
			code: `${WAIT_FOR}const o = { get w() { return waitFor(() => {}); } };\ntest('a', () => { o.w(); });`,
		},
		{
			name: 'dynamic object key is not resolved',
			code: `${WAIT_FOR}const o = { [k]: () => waitFor(() => {}) };\ntest('a', () => { o.w(); });`,
		},
		{
			name: 'property of a function is not resolved',
			code: `${WAIT_FOR}const w = () => waitFor(() => {});\nfunction f() {}\ntest('a', () => { f.w(); });`,
		},
		{
			name: 'dynamic member call is not resolved',
			code: `${WAIT_FOR}const o = { w: () => waitFor(() => {}) };\ntest('a', () => { o[k](); });`,
		},
		{
			name: 'uninitialised variable is not a wrapper',
			code: `${WAIT_FOR}const w = () => waitFor(() => {});\nlet x;\ntest('a', () => { x(); });`,
		},
		{
			name: 'cyclic aliases are not resolved',
			code: `${WAIT_FOR}const w = () => waitFor(() => {});\nvar a = b;\nvar b = a;\ntest('a', () => { a(); });`,
		},
		{
			name: 'dynamic destructured key is not resolved',
			code: `${WAIT_FOR}const setup = () => ({ w: () => waitFor(() => {}) });\ntest('a', () => {\n  const { [k]: alias } = setup();\n  alias();\n});`,
		},
	],
	invalid: [
		{
			name: 'wrapper reached through an object spread',
			code: `${WAIT_FOR}const base = { w: () => waitFor(() => {}) };\nconst o = { ...base };\ntest('a', () => { o.w(); });`,
			errors: [{ messageId: WRAPPER, data: { name: 'w' }, line: 4, column: 21, endLine: 4, endColumn: 22 }],
			output: `${WAIT_FOR}const base = { w: () => waitFor(() => {}) };\nconst o = { ...base };\ntest('a', async () => { await o.w(); });`,
		},
		{
			name: 'spreads without the key are skipped',
			code: `${WAIT_FOR}const o = { w: () => waitFor(() => {}), ...other, ...{} };\ntest('a', () => { o.w(); });`,
			errors: [{ messageId: WRAPPER, data: { name: 'w' }, line: 3, column: 21, endLine: 3, endColumn: 22 }],
			output: `${WAIT_FOR}const o = { w: () => waitFor(() => {}), ...other, ...{} };\ntest('a', async () => { await o.w(); });`,
		},
		{
			name: 'getter cannot be made async: no fix',
			code: `${WAIT_FOR}class A {\n  get x() {\n    waitFor(() => {});\n    return 1;\n  }\n}`,
			errors: [{ messageId: UTIL, data: { name: 'waitFor' }, line: 4, column: 5, endLine: 4, endColumn: 12 }],
			output: null,
		},
		{
			name: 'promise variable reassigned before being handled',
			code: `${WAIT_FOR}test('a', async () => {\n  let p = waitFor(() => {});\n  p = null;\n});`,
			errors: [{ messageId: UTIL, data: { name: 'waitFor' }, line: 3, column: 11, endLine: 3, endColumn: 18 }],
			output: null,
		},
	],
});
