import rule from '../../src/rules/no-container.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const IMPORT = "import { render } from '@testing-library/react';\n";
const noContainer = (line: number, column: number, endLine: number, endColumn: number) => ({
	messageId: 'noContainer',
	line,
	column,
	endLine,
	endColumn,
});

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'script source (require), no container use',
			filename: 'MyComponent.test.cjs',
			code: "const { render } = require('@testing-library/react');\nconst { getByText } = render(component);\ngetByText('a');",
		},
		{
			name: 'names are matched only after the render declarator, as upstream (traversal order)',
			code: `${IMPORT}function helper(container) {\n  container.querySelector('a');\n}\nconst { container } = render(<App />);`,
		},
		{
			name: 'a container default is not a tracked name, as upstream (AssignmentPattern)',
			code: `${IMPORT}const { container = document.body } = render(<App />);\nconst { container: c = document.body } = render(<App />);\nfunction f(container, c) {\n  container.querySelector('a');\n  c.querySelector('a');\n}`,
		},
		{
			name: '`container` property access without a call',
			code: `${IMPORT}const view = render(<App />);\nexpect(view.container).toBeDefined();`,
		},
		{
			name: 'TS non-null assertion ends the chain, as upstream (MemberExpression recursion only)',
			code: `${IMPORT}const { container } = render(<App />);\ncontainer.firstElementChild!.querySelector('x');\ncontainer.firstElementChild!.attributes.getNamedItem('x')!.textContent;`,
		},
		{
			name: 'non-null assertion on the render result container',
			code: `${IMPORT}const view = render(<App />);\nview.container!.querySelector('a');`,
		},
		{
			name: 'non-null assertion on a destructured container',
			code: `${IMPORT}const { container } = render(<App />);\ncontainer!.querySelector('a');`,
		},
		{
			name: '`as` and `satisfies` wrappers end the chain',
			code: `${IMPORT}const { container } = render(<App />);\n(container as HTMLElement).querySelector('a');\n(container satisfies HTMLElement).querySelector('a');`,
		},
		{
			name: 'computed string `container` property, other properties and non-member callees',
			code: `${IMPORT}const view = render(<App />);\nview['container'].querySelector('a');\nview.foo.querySelector('a');\n(a || b)();`,
		},
		{
			name: '`container` of something that is not a render result',
			code: `${IMPORT}const view = makeView();\nview.container.querySelector('a');`,
		},
	],
	invalid: [
		{
			name: 'a shadowing `container` parameter matches by name, as upstream',
			code: `${IMPORT}const { container } = render(<App />);\nfunction helper(container) {\n  container.querySelector('a');\n}`,
			errors: [noContainer(4, 3, 4, 26)],
		},
		{
			name: 'a renamed container name matches a callback parameter, as upstream',
			code: `${IMPORT}const { container: wrapper } = render(<App />);\nstep((wrapper) => wrapper.querySelector('a'));`,
			errors: [noContainer(3, 19, 3, 40)],
		},
		{
			name: 'a render result name matches another binding, as upstream',
			code: `${IMPORT}const view = render(<App />);\nfunction f(view) {\n  view.container.querySelector('a');\n}`,
			errors: [noContainer(4, 8, 4, 17)],
		},
		{
			name: 'a nested destructured container method name matches another binding, as upstream',
			code: `${IMPORT}const { container: { querySelector, ['x']: y, getElementById: byId } } = render(<App />);\nfunction f(querySelector, byId) {\n  querySelector('a');\n  byId('b');\n}`,
			// upstream records the property key (\`getElementById\`), not the local alias
			errors: [noContainer(4, 3, 4, 21)],
		},
		{
			name: 'a render wrapper returning the container: the container name wins, as upstream',
			code: `${IMPORT}function renderIt() {\n  const { container } = render(<App />);\n  return container;\n}\ntest('a', () => {\n  const container = renderIt();\n  container.querySelector('a');\n});`,
			errors: [noContainer(8, 3, 8, 26)],
		},
		{
			name: 'script source (require)',
			filename: 'MyComponent.test.cjs',
			code: "const { render } = require('@testing-library/react');\nconst { container } = render(component);\ncontainer.querySelector('a');",
			errors: [noContainer(3, 1, 3, 24)],
		},
		{
			name: 'parenthesised container and optional chaining',
			code: `${IMPORT}const { container } = render(<App />);\n(container)?.querySelector('a');`,
			errors: [noContainer(3, 1, 3, 27)],
		},
		{
			name: 'parenthesised container in the chain',
			code: `${IMPORT}const { container } = render(<App />);\n(container).querySelector('x');`,
			errors: [noContainer(3, 1, 3, 26)],
		},
		{
			name: 'computed identifier `container` property of a render result (ESTree Identifier property)',
			code: `${IMPORT}const view = render(<App />);\nview[container].querySelector('a');`,
			errors: [noContainer(3, 6, 3, 15)],
		},
		{
			name: 'chained member through the destructured container',
			code: `${IMPORT}const { container } = render(<App />);\ncontainer.firstElementChild.querySelector('x');`,
			errors: [noContainer(3, 1, 3, 28)],
		},
		{
			name: 'renamed container with a default value (improvement)',
			code: `${IMPORT}const { container: root = document.body } = render(<App />);\nroot.querySelector('a');`,
			errors: [noContainer(3, 1, 3, 19)],
		},
		{
			name: 'every render result is tracked, not only the last one (improvement)',
			code: `${IMPORT}const view = render(<App />);\nconst other = render(<Other />);\nview.container.querySelector('a');`,
			errors: [noContainer(4, 6, 4, 15)],
		},
		{
			name: 'renamed nested destructuring resolves through the binding (improvement)',
			code: `${IMPORT}const { container: { querySelector: qs } } = render(<App />);\nqs('a');`,
			errors: [noContainer(3, 1, 3, 8)],
		},
		{
			name: 'hoisted render wrapper declared after its use (improvement)',
			code: `${IMPORT}test('a', () => {\n  const { container } = setup();\n  container.querySelector('a');\n});\nfunction setup() {\n  return render(<App />);\n}`,
			errors: [noContainer(4, 3, 4, 26)],
		},
	],
});

new BiomeRuleTester(rule.name, rule.messages).run('coverage: render', {
	valid: [
		{
			name: 'computed key in the destructured render result is not followed (upstream)',
			code: `${IMPORT}const { ['container']: c } = render(<App />);\nc.querySelector('x');`,
		},
	],
	invalid: [],
});
