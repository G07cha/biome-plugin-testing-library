import rule from '../../src/rules/prefer-screen-queries.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const RTL = "import { render, screen, within } from '@testing-library/react';\n";
const err = (name: string, line: number, column: number) => ({
	messageId: 'preferScreenQueries',
	data: { name },
	line,
	column,
	endLine: line,
	endColumn: column + name.length,
});

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'script source: aliased screen from require',
			code: "const { screen: s } = require('@testing-library/react');\ns.getByText('a');",
		},
		{
			name: 'TS-wrapped object is not an identifier',
			code: `${RTL}(component as any).getByText('a');`,
		},
		{
			name: 'within variable through parentheses',
			code: `${RTL}const section = (within(el));\nsection.getByText('a');`,
		},
		{
			name: 'query destructured from within() with a default value',
			code: `${RTL}const { getByText = fallback } = within(el);\ngetByText('a');`,
		},
		{
			name: 'render with a shorthand container option',
			code: `${RTL}const { getByText } = render(<A />, { container });\ngetByText('a');`,
		},
		{
			name: 'query destructured from within() with an explicit same-name key',
			code: `${RTL}const { getByText: getByText } = within(el);\ngetByText('a');`,
		},
	],
	invalid: [
		{
			name: 'parenthesised render call',
			code: `${RTL}(render(<A />)).getByText('a');`,
			errors: [err('getByText', 2, 17)],
		},
		{
			name: 'optional chaining',
			code: `${RTL}component?.getByText('a');`,
			errors: [err('getByText', 2, 12)],
		},
		{
			name: 'comment between object and query',
			code: `${RTL}component /* c */ .getByText('a');`,
			errors: [err('getByText', 2, 20)],
		},
		{
			name: 'improvement: render wrapper declared after its use (hoisting)',
			code: `${RTL}test('a', () => {\n  setup().getByText('a');\n});\nfunction setup() {\n  return render(<A />);\n}`,
			errors: [err('getByText', 3, 11)],
		},
		{
			name: 'improvement: same query name destructured from within() in another scope',
			code: `${RTL}test('a', () => {\n  const { getByText } = within(el);\n  getByText('a');\n});\ntest('b', () => {\n  const { getByText } = render(<A />);\n  getByText('a');\n});`,
			errors: [err('getByText', 8, 3)],
		},
		{
			name: 'improvement: same variable name bound to within() in another scope',
			code: `${RTL}test('a', () => {\n  const view = within(el);\n  view.getByText('a');\n});\ntest('b', () => {\n  const view = render(<A />);\n  view.getByText('a');\n});`,
			errors: [err('getByText', 8, 8)],
		},
		{
			name: 'query renamed from another query of within(): the safe name is the key',
			code: `${RTL}const { getByText: getByRole } = within(el);\ngetByRole('a');`,
			errors: [err('getByRole', 3, 1)],
		},
		{
			name: 'string and computed keys of within() are not safe names (ESTree Literal keys)',
			code: `${RTL}const { 'getByText': getByText } = within(el);\ngetByText('a');\nconst { ['getByRole']: getByRole } = within(el);\ngetByRole('a');`,
			errors: [err('getByText', 3, 1), err('getByRole', 5, 1)],
		},
		{
			name: 'undeclared query, and a query held in a plain variable',
			code: `${RTL}getByText('a');\nconst getByRole = within(el).getByRole;\ngetByRole('a');`,
			errors: [err('getByText', 2, 1), err('getByRole', 4, 1)],
		},
		{
			name: 'query destructured in a parameter or a nested pattern',
			code: `${RTL}function f({ getByText }) {\n  getByText('a');\n}\nconst { a: { getByRole } } = within(el);\ngetByRole('a');`,
			errors: [err('getByText', 3, 3), err('getByRole', 6, 1)],
		},
		{
			name: 'query destructured from a member call',
			code: `${RTL}const { getByText } = utils.make();\ngetByText('a');`,
			errors: [err('getByText', 3, 1)],
		},
		{
			name: 'render options with a spread or a string key are not container options',
			code: `${RTL}render(<A />, { ...opts }).getByText('a');\nrender(<A />, { 'container': c }).getByText('a');`,
			errors: [err('getByText', 2, 28), err('getByText', 3, 35)],
		},
		{
			name: 'script source: destructured from render via require',
			code: "const { render } = require('@testing-library/react');\nconst { getByText } = render(<A />);\ngetByText('a');",
			errors: [err('getByText', 3, 1)],
		},
	],
});
