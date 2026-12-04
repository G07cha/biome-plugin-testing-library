import rule from '../../src/rules/render-result-naming-convention.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const IMPORT = "import { render } from '@testing-library/react';\n";

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'script source (require), destructured',
			filename: 'MyComponent.test.cjs',
			code: "const { render } = require('@testing-library/react');\nconst { getByText } = render(component);",
		},
		{
			name: 'array destructuring is not a named result',
			code: `${IMPORT}const [first] = render(<App />);`,
		},
		{
			name: 'TS-wrapped render result is not a render declarator (like upstream)',
			code: `${IMPORT}const wrapper = render(<App />) as RenderResult;`,
		},
		{
			name: 'shadowed wrapper name does not resolve to the render wrapper',
			code: `${IMPORT}const setup = () => render(<App />);\ntest('a', () => {\n  const setup = () => 42;\n  const wrapper = setup();\n});`,
		},
		{
			name: 'wrapper returning a render result variable is not a wrapper',
			code: `${IMPORT}const setup = () => {\n  const view = render(<App />);\n  return view;\n};\nconst wrapper = setup();`,
		},
	],
	invalid: [
		{
			name: 'script source (require)',
			filename: 'MyComponent.test.cjs',
			code: "const { render } = require('@testing-library/react');\nconst wrapper = render(component);",
			errors: [
				{
					messageId: 'renderResultNamingConvention',
					data: { renderResultName: 'wrapper' },
					line: 2,
					column: 7,
					endLine: 2,
					endColumn: 34,
				},
			],
		},
		{
			name: 'parenthesised render call',
			code: `${IMPORT}const wrapper = (render(<App />));`,
			errors: [
				{
					messageId: 'renderResultNamingConvention',
					data: { renderResultName: 'wrapper' },
					line: 2,
					column: 7,
					endLine: 2,
					endColumn: 34,
				},
			],
		},
		{
			name: 'optional chaining on a namespace import',
			code: "import * as RTL from '@testing-library/react';\nconst wrapper = RTL?.render(<App />);",
			errors: [
				{
					messageId: 'renderResultNamingConvention',
					data: { renderResultName: 'wrapper' },
					line: 2,
					column: 7,
					endLine: 2,
					endColumn: 37,
				},
			],
		},
		{
			name: 'hoisted wrapper declared after its use (improvement: no traversal order)',
			code: `${IMPORT}test('a', () => {\n  const wrapper = setup();\n});\nfunction setup() {\n  return render(<App />);\n}`,
			errors: [
				{
					messageId: 'renderResultNamingConvention',
					data: { renderResultName: 'wrapper' },
					line: 3,
					column: 9,
					endLine: 3,
					endColumn: 26,
				},
			],
		},
		{
			name: 'async wrapper returning an awaited render',
			code: `${IMPORT}const setup = async () => {\n  return await render(<App />);\n};\ntest('a', async () => {\n  const wrapper = await setup();\n});`,
			errors: [
				{
					messageId: 'renderResultNamingConvention',
					data: { renderResultName: 'wrapper' },
					line: 6,
					column: 9,
					endLine: 6,
					endColumn: 32,
				},
			],
		},
	],
});

new BiomeRuleTester(rule.name, rule.messages).run('coverage: render', {
	valid: [
		{
			name: 'declarator without initializer',
			code: `${IMPORT}let wrapper;`,
		},
		{
			name: 'callee bound to something other than a function',
			code: `${IMPORT}const setup = makeSetup();\nconst wrapper = setup();`,
		},
	],
	invalid: [
		{
			name: 'render wrapper declared as a function expression',
			code: `${IMPORT}const setup = function () {\n  return render(<App />);\n};\nconst wrapper = setup();`,
			errors: [
				{
					messageId: 'renderResultNamingConvention',
					data: { renderResultName: 'wrapper' },
					line: 5,
					column: 7,
					endLine: 5,
					endColumn: 24,
				},
			],
		},
	],
});
