import rule from '../../src/rules/no-wait-for-side-effects.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const error = (line: number, column: number, endLine: number, endColumn: number) => ({
	messageId: 'noSideEffectsWaitFor',
	line,
	column,
	endLine,
	endColumn,
});

const imp = "import { waitFor, fireEvent } from '@testing-library/react';\n";

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'non side-effect statement, and a computed identifier `[then]` callback (ESTree Identifier property)',
			code: `${imp}await waitFor(() => {\n  if (x) {}\n});\nawait waitFor(() => {})[then](() => {\n  fireEvent.click(el);\n});`,
		},
		{
			name: 'TS-wrapped implicit return (ESTree TSAsExpression is not matched)',
			code: `${imp}async () => {\n  await waitFor(() => fireEvent.click(b) as any);\n};`,
		},
		{
			name: '.then callback with a block body',
			code: `${imp}async () => {\n  await waitFor(() => expect(a).toBe(1)).then(() => {\n    fireEvent.click(b);\n  });\n};`,
		},
		{
			name: 'shadowed fireEvent with utils-module set',
			settings: { 'testing-library/utils-module': 'test-utils' },
			code: "import { waitFor } from '@testing-library/react';\nasync () => {\n  const fireEvent = { click() {} };\n  await waitFor(() => {\n    fireEvent.click(b);\n  });\n};",
		},
	],
	invalid: [
		{
			name: 'computed string `then` is not a then callback (ESTree Literal property)',
			code: `${imp}await waitFor(() => {})['then'](() => {\n  fireEvent.click(el);\n});`,
			errors: [error(3, 3, 3, 23)],
			output: `${imp}fireEvent.click(el);`,
		},
		{
			name: 'waitFor outside a statement (export default)',
			code: `${imp}export default waitFor(() => {\n  fireEvent.click(el);\n});`,
			errors: [error(3, 3, 3, 23)],
			output: `${imp}export default fireEvent.click(el);`,
		},
		{
			name: 'leading comment moves with the side effect',
			code: `${imp}async () => {\n  await waitFor(() => {\n    expect(a).toBe(1);\n    // click it\n    fireEvent.click(b);\n  });\n};`,
			errors: [error(6, 5, 6, 24)],
			output: `${imp}async () => {\n  // click it\n  fireEvent.click(b);\n  await waitFor(() => {\n    expect(a).toBe(1);\n  });\n};`,
		},
		{
			name: 'trailing line comment on the only statement',
			code: `${imp}async () => {\n  await waitFor(() => {\n    fireEvent.click(b); // click it\n  });\n};`,
			errors: [error(4, 5, 4, 24)],
			output: `${imp}async () => {\n  fireEvent.click(b); // click it\n};`,
		},
		{
			name: 'parenthesised implicit return',
			code: `${imp}async () => {\n  await waitFor(() => (fireEvent.click(b)));\n};`,
			errors: [error(3, 24, 3, 42)],
			output: `${imp}async () => {\n  fireEvent.click(b);\n};`,
		},
		{
			name: 'optional chaining',
			code: `${imp}async () => {\n  await waitFor(() => {\n    fireEvent?.click(b);\n    expect(a).toBe(1);\n  });\n};`,
			errors: [error(4, 5, 4, 25)],
			output: `${imp}async () => {\n  fireEvent?.click(b);\n  await waitFor(() => {\n    expect(a).toBe(1);\n  });\n};`,
		},
		{
			name: 'waitFor result assigned to a variable',
			code: `${imp}async () => {\n  const x = await waitFor(() => {\n    fireEvent.click(b);\n  });\n};`,
			errors: [error(4, 5, 4, 24)],
			output: `${imp}async () => {\n  const x = fireEvent.click(b);\n};`,
		},
		{
			name: 'several side effects converge to a fix point (order kept)',
			code: `${imp}async () => {\n  await waitFor(() => {\n    fireEvent.click(a);\n    fireEvent.click(b);\n    expect(c).toBe(1);\n  });\n};`,
			errors: [error(4, 5, 4, 24), error(5, 5, 5, 24)],
			output: `${imp}async () => {\n  fireEvent.click(a);\n  fireEvent.click(b);\n  await waitFor(() => {\n    expect(c).toBe(1);\n  });\n};`,
		},
		{
			name: 'script source (require)',
			filename: 'MyComponent.test.js',
			code: "const { waitFor, fireEvent } = require('@testing-library/react');\nasync function t() {\n  await waitFor(function () {\n    fireEvent.click(b);\n  });\n}",
			errors: [error(4, 5, 4, 24)],
			output:
				"const { waitFor, fireEvent } = require('@testing-library/react');\nasync function t() {\n  fireEvent.click(b);\n}",
		},
	],
});
