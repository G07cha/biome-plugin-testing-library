import rule from '../../src/rules/no-wait-for-multiple-assertions.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const error = (line: number, column: number, endLine: number, endColumn: number) => ({
	messageId: 'noWaitForMultipleAssertion',
	line,
	column,
	endLine,
	endColumn,
});

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: '`expect` statements that are not `expect(x).matcher()` calls',
			code: "import { waitFor } from '@testing-library/react';\nawait waitFor(async () => {\n  expect;\n  expect;\n  expect(a);\n  expect(a);\n  await expect(a).resolves.toBe(1);\n  await expect(a).resolves.toBe(1);\n});",
		},
		{
			name: 'different expect arguments',
			code: 'async () => {\n  await waitFor(() => {\n    expect(a).toBe(1);\n    expect(b).toBe(2);\n  });\n};',
		},
		{
			name: '.not chains are not counted (upstream getExpectArgument)',
			code: 'async () => {\n  await waitFor(() => {\n    expect(a).not.toBe(1);\n    expect(a).not.toBe(2);\n  });\n};',
		},
		{
			name: 'shadowed waitFor with utils-module set',
			settings: { 'testing-library/utils-module': 'test-utils' },
			code: "import { screen } from '@testing-library/react';\nasync () => {\n  const waitFor = (cb) => cb();\n  await waitFor(() => {\n    expect(a).toBe(1);\n    expect(a).toBe(2);\n  });\n};",
		},
	],
	invalid: [
		{
			name: 'leading comment moves with the statement',
			code: 'async () => {\n  await waitFor(() => {\n    expect(a).toBe(1);\n    // second\n    expect(a).toBe(2);\n  });\n};',
			errors: [error(5, 5, 5, 23)],
			output:
				'async () => {\n  await waitFor(() => {\n    expect(a).toBe(1);\n  });\n  // second\n  expect(a).toBe(2);\n};',
		},
		{
			name: 'trailing comment moves with the statement',
			code: 'async () => {\n  await waitFor(() => {\n    expect(a).toBe(1);\n    expect(a).toBe(2); // second\n  });\n};',
			errors: [error(4, 5, 4, 23)],
			output:
				'async () => {\n  await waitFor(() => {\n    expect(a).toBe(1);\n  });\n  expect(a).toBe(2); // second\n};',
		},
		{
			name: 'parenthesised callback and TS-wrapped expect argument',
			code: 'async () => {\n  await waitFor((function () {\n    expect(a as number).toBe(1);\n    expect(a as number).toBe(2);\n  }));\n};',
			errors: [error(4, 5, 4, 33)],
			output:
				'async () => {\n  await waitFor(function () {\n    expect(a as number).toBe(1);\n  });\n  expect(a as number).toBe(2);\n};',
		},
		{
			name: 'parenthesised expect argument compares like ESTree',
			code: 'async () => {\n  await waitFor(() => {\n    expect((a)).toBe(1);\n    expect(a).toBe(2);\n  });\n};',
			errors: [error(4, 5, 4, 23)],
			output: 'async () => {\n  await waitFor(() => {\n    expect(a).toBe(1);\n  });\n  expect(a).toBe(2);\n};',
		},
		{
			name: 'optional chaining on the matcher',
			code: 'async () => {\n  await waitFor(() => {\n    expect(a)?.toBe(1);\n    expect(a)?.toBe(2);\n  });\n};',
			errors: [error(4, 5, 4, 24)],
			output: 'async () => {\n  await waitFor(() => {\n    expect(a)?.toBe(1);\n  });\n  expect(a)?.toBe(2);\n};',
		},
		{
			name: 'three duplicates converge to a fix point',
			code: 'async () => {\n  await waitFor(() => {\n    expect(a).toBe(1);\n    expect(a).toBe(2);\n    expect(a).toBe(3);\n  });\n};',
			errors: [error(4, 5, 4, 23), error(5, 5, 5, 23)],
			output:
				'async () => {\n  await waitFor(() => {\n    expect(a).toBe(1);\n  });\n  expect(a).toBe(3);\n  expect(a).toBe(2);\n};',
		},
		{
			name: 'script source (require)',
			filename: 'MyComponent.test.js',
			code: "const { waitFor } = require('@testing-library/react');\nasync function t() {\n  await waitFor(() => {\n    expect(a).toBe(1);\n    expect(a).toBe(2);\n  });\n}",
			errors: [error(5, 5, 5, 23)],
			output:
				"const { waitFor } = require('@testing-library/react');\nasync function t() {\n  await waitFor(() => {\n    expect(a).toBe(1);\n  });\n  expect(a).toBe(2);\n}",
		},
	],
});

new BiomeRuleTester(rule.name, rule.messages).run('coverage: wait-for', {
	valid: [],
	invalid: [
		{
			name: 'awaited waitFor in a declaration: the statement goes right after the call (upstream)',
			code: 'async () => {\n  const r = await waitFor(() => {\n    expect(a).toBe(1);\n    expect(a).toBe(2);\n  });\n};',
			errors: [error(4, 5, 4, 23)],
			output:
				'async () => {\n  const r = await waitFor(() => {\n    expect(a).toBe(1);\n  });\n  expect(a).toBe(2);\n};',
		},
		{
			name: 'waitFor outside any statement (export default) is not indented',
			code: 'export default waitFor(() => {\n  expect(a).toBe(1);\n  expect(a).toBe(2);\n});',
			errors: [error(3, 3, 3, 21)],
			output: 'export default waitFor(() => {\n  expect(a).toBe(1);\n});\nexpect(a).toBe(2);',
		},
	],
});
