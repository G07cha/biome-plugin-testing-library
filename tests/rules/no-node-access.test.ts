import rule from '../../src/rules/no-node-access.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const RTL = "import { screen, render } from '@testing-library/react';\n";

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'no Testing Library import (Aggressive Reporting skipped)',
			code: "const el = document.querySelector('a');",
		},
		{
			name: 'chained access: only the outermost member is checked (upstream)',
			code: `${RTL}const id = node.parentElement.id;`,
		},
		{
			name: 'event handler on a query from a namespace import is not resolved',
			code: "import * as rtl from '@testing-library/react';\nrtl.screen.getByText('a').click();",
		},
		{
			name: 'event handler on a shadowed screen',
			code: `${RTL}function f(screen) { screen.getByText('a').click(); }`,
		},
		{
			name: 'event handler behind a TS non-null assertion',
			code: `${RTL}screen.getByText('a')!.click();`,
		},
		{
			name: 'private name and member outside an expression statement or a declarator',
			code: `${RTL}class A {\n  #firstChild;\n  m() {\n    return this.#firstChild;\n  }\n}\nfunction f() {\n  return node.firstChild;\n}`,
		},
		{
			name: 'props member through parentheses',
			code: `${RTL}const c = (props).children;`,
		},
	],
	invalid: [
		{
			name: 'script source (require)',
			code: "const { screen } = require('@testing-library/react');\nscreen.getByText('a').click();",
			errors: [{ messageId: 'noNodeAccess', line: 2, column: 23 }],
		},
		{
			name: 'parenthesised and TS-wrapped object',
			code: `${RTL}const el = (screen.getByText('a') as HTMLElement).parentElement;`,
			errors: [{ messageId: 'noNodeAccess', line: 2, column: 51 }],
		},
		{
			name: 'optional chaining',
			code: `${RTL}const el = screen.getByText('a')?.firstChild;`,
			errors: [{ messageId: 'noNodeAccess', line: 2, column: 35 }],
		},
		{
			name: 'computed identifier property (ESTree Identifier property)',
			code: `${RTL}const el = node[firstChild];`,
			errors: [{ messageId: 'noNodeAccess', line: 2, column: 17 }],
		},
		{
			name: 'member inside a declarator inside an expression statement is reported once',
			code: `${RTL}test('a', () => {\n  const el = node.firstChild;\n});`,
			errors: [{ messageId: 'noNodeAccess', line: 3, column: 19 }],
		},
		{
			name: 'declarator in a callback of an expression statement: one error (upstream reports it twice)',
			code: `${RTL}it('x', () => { const a = container.querySelector('d'); });`,
			errors: [{ messageId: 'noNodeAccess', line: 2, column: 37, endLine: 2, endColumn: 50 }],
		},
		{
			name: 'member assignment target',
			code: `${RTL}node.firstChild = other;`,
			errors: [{ messageId: 'noNodeAccess', line: 2, column: 6 }],
		},
		{
			name: 'computed string event handler method',
			code: `${RTL}screen.getByText('a')['click']();`,
			errors: [{ messageId: 'noNodeAccess', line: 2, column: 23 }],
		},
		{
			name: 'comment inside the member expression',
			code: `${RTL}const el = node /* x */ .closest('a');`,
			errors: [{ messageId: 'noNodeAccess', line: 2, column: 26 }],
		},
	],
});

new BiomeRuleTester(rule.name, rule.messages).run('coverage: resolve', {
	valid: [
		{
			name: 'chain rooted at `this`',
			code: `${RTL}class A {\n  m() {\n    this.getByText('a').click();\n  }\n}`,
		},
		{
			name: 'chain rooted at a string literal',
			code: `${RTL}'x'.getByText('a').click();`,
		},
		{
			name: 'chain through a numeric computed key',
			code: `${RTL}screen[0].getByText('a').click();`,
		},
		{
			name: 'chain through a private name',
			code: `${RTL}class A {\n  #s = screen;\n  m() {\n    screen.#s.getByText('a').click();\n  }\n}`,
		},
		{
			name: 'type-only import',
			code: "import type { screen } from '@testing-library/react';\nscreen.getByText('a').click();",
		},
		{
			name: 'type-only import specifier',
			code: "import { type screen } from '@testing-library/react';\nscreen.getByText('a').click();",
		},
		{
			name: 'import from a non Testing Library module',
			code: "import { screen } from 'other-lib';\nscreen.getByText('a').click();",
		},
	],
	invalid: [],
});
