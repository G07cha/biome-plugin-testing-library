import rule from '../../src/rules/no-render-in-lifecycle.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const IMPORT = "import { render } from '@testing-library/react';\n";

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'script source (require), render in a test',
			filename: 'MyComponent.test.cjs',
			code: "const { render } = require('@testing-library/react');\ntest('a', () => {\n  render(component);\n});",
		},
		{
			name: 'shadowed wrapper name does not resolve to the render wrapper',
			code: `${IMPORT}const setup = () => render(<App />);\nbeforeEach(() => {\n  const setup = () => 42;\n  setup();\n});`,
		},
		{
			name: 'allowed hook',
			code: `${IMPORT}beforeAll(() => {\n  render(<App />);\n});`,
			options: [{ allowTestingFrameworkSetupHook: 'beforeAll' }],
		},
		{
			name: 'TS-wrapped callee is not an identifier chain (like upstream)',
			code: `${IMPORT}beforeEach(() => {\n  ((render as typeof render))(<App />);\n});`,
		},
	],
	invalid: [
		{
			name: 'script source (require)',
			filename: 'MyComponent.test.cjs',
			code: "const { render } = require('@testing-library/react');\nbeforeEach(() => {\n  render(component);\n});",
			errors: [
				{
					messageId: 'noRenderInSetup',
					data: { name: 'beforeEach' },
					line: 3,
					column: 3,
					endLine: 3,
					endColumn: 9,
				},
			],
		},
		{
			name: 'optional chaining on a namespace import',
			code: "import * as RTL from '@testing-library/react';\nbeforeEach(() => {\n  RTL?.render(<App />);\n});",
			errors: [
				{
					messageId: 'noRenderInSetup',
					data: { name: 'beforeEach' },
					line: 3,
					column: 8,
					endLine: 3,
					endColumn: 14,
				},
			],
		},
		{
			name: 'hoisted wrapper declared after the hook (improvement: no traversal order)',
			code: `${IMPORT}beforeAll(() => {\n  setup();\n});\nfunction setup() {\n  return render(<App />);\n}`,
			errors: [
				{
					messageId: 'noRenderInSetup',
					data: { name: 'beforeAll' },
					line: 3,
					column: 3,
					endLine: 3,
					endColumn: 8,
				},
			],
		},
		{
			name: 'parenthesised hook callee',
			code: `${IMPORT}(beforeEach)(() => {\n  render(<App />);\n});`,
			errors: [
				{
					messageId: 'noRenderInSetup',
					data: { name: 'beforeEach' },
					line: 3,
					column: 3,
					endLine: 3,
					endColumn: 9,
				},
			],
		},
	],
});
