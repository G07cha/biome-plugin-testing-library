import rule from '../../src/rules/no-wait-for-snapshot.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const error = (name: string, line: number, column: number, endColumn: number) => ({
	messageId: 'noWaitForSnapshot',
	data: { name },
	line,
	column,
	endLine: line,
	endColumn,
});

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'callees that are not an async util identifier, and a string object key',
			code: "import { waitFor } from '@testing-library/react';\nclass A {\n  #waitFor(cb) {}\n  async m() {\n    await this.#waitFor(() => expect(a).toMatchSnapshot());\n  }\n}\nawait utils['waitFor'](() => expect(a).toMatchSnapshot());\nawait (a || b)(() => expect(a).toMatchSnapshot());\nawait waitFor(() => ({ 'toMatchSnapshot': 1 }));",
		},
		{
			name: 'snapshot outside of waitFor',
			code: "import { waitFor } from '@testing-library/react';\nasync () => {\n  await waitFor(() => expect(a).toBe(1));\n  expect(a).toMatchSnapshot();\n};",
		},
		{
			name: 'waitFor from another module with utils-module set',
			code: "import { waitFor } from 'somewhere-else';\nasync () => {\n  await waitFor(() => expect(a).toMatchSnapshot());\n};",
			settings: { 'testing-library/utils-module': 'test-utils' },
		},
		{
			name: 'TS-wrapped namespace object is not resolved (like upstream getPropertyIdentifierNode)',
			code: "import * as rtl from '@testing-library/react';\nasync () => {\n  await (rtl as any).waitFor(() => expect(a).toMatchSnapshot());\n};",
			settings: { 'testing-library/utils-module': 'test-utils' },
		},
		{
			name: 'JSX identifier is not an ESTree Identifier',
			code: "import { waitFor } from '@testing-library/react';\nwaitFor(() => <toMatchSnapshot />);",
		},
	],
	invalid: [
		{
			name: 'computed identifier async util and an identifier object key (ESTree Identifier)',
			code: "import { waitFor } from '@testing-library/react';\nawait utils[waitFor](() => expect(a).toMatchSnapshot());\nawait waitFor(() => ({ toMatchSnapshot: 1 }));",
			errors: [error('waitFor', 2, 38, 53), error('waitFor', 3, 24, 39)],
		},
		{
			name: 'script source (require)',
			code: "const { waitFor } = require('@testing-library/react');\nasync () => {\n  await waitFor(() => expect(a).toMatchSnapshot());\n};",
			errors: [error('waitFor', 3, 33, 48)],
		},
		{
			name: 'parenthesised and TS-wrapped expect',
			code: "import * as rtl from '@testing-library/react';\nasync () => {\n  await (rtl.waitFor)(() => (expect(a)!).toMatchInlineSnapshot());\n};",
			errors: [error('waitFor', 3, 42, 63)],
		},
		{
			name: 'optional chaining',
			code: "import * as rtl from '@testing-library/react';\nasync () => {\n  await rtl?.waitForElementToBeRemoved?.(() => expect(a)?.toMatchSnapshot());\n};",
			errors: [error('waitForElementToBeRemoved', 3, 59, 74)],
		},
		{
			name: 'renamed import keeps the local name in the message',
			code: "import { waitFor as wf } from '@testing-library/react';\nasync () => {\n  await wf(() => {\n    // snapshot\n    expect(a).toMatchSnapshot();\n  });\n};",
			errors: [error('wf', 5, 15, 30)],
		},
	],
});
