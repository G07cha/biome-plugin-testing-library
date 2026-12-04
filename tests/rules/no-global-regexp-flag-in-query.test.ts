import rule from '../../src/rules/no-global-regexp-flag-in-query.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const error = (line: number, column: number, endColumn: number) => ({
	messageId: 'noGlobalRegExpFlagInQuery',
	line,
	column,
	endLine: line,
	endColumn,
});

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'TS-wrapped regex argument is not an ESTree Literal',
			code: 'screen.getByText(/a/g as RegExp);',
		},
		{
			name: 'shadowed regex variable (binding resolution, upstream matched by name)',
			code: 'const r = /a/g;\nfunction f(r) {\n  screen.getByText(r);\n}',
		},
		{
			name: 'regex variable declared in another scope with the same name',
			code: "function a() {\n  const r = /a/g;\n}\nfunction b() {\n  const r = 'text';\n  screen.getByText(r);\n}",
		},
		{
			name: 'not a query',
			code: 'screen.findSomething(/a/g);',
		},
		{
			name: 'options without a literal identifier `name` property, and an undeclared argument',
			code: "screen.getByRole('button', { ...opts, name, label: /a/g });\nscreen.getByRole('button', { 'name': /a/g });\nscreen.getByRole('button', { name: pattern });\nscreen.getByText(undeclared);",
		},
	],
	invalid: [
		{
			name: 'computed identifier `[name]` key (ESTree Identifier key)',
			code: "screen.getByRole('button', { [name]: /a/g });",
			errors: [error(1, 38, 42)],
			output: "screen.getByRole('button', { [name]: /a/ });",
		},
		{
			name: 'script source (require)',
			code: "const { screen } = require('@testing-library/react');\nscreen.getByText(/a/g);",
			errors: [error(2, 18, 22)],
			output: "const { screen } = require('@testing-library/react');\nscreen.getByText(/a/);",
		},
		{
			name: 'parenthesised regex',
			code: 'screen.getByText((/a/gi));',
			errors: [error(1, 19, 24)],
			output: 'screen.getByText((/a/i));',
		},
		{
			name: 'optional chaining and comments around the literal',
			code: 'screen?.getByText(/* keep */ /a/mg /* me */);',
			errors: [error(1, 30, 35)],
			output: 'screen?.getByText(/* keep */ /a/m /* me */);',
		},
		{
			name: 'name option of a role query',
			code: "screen.getByRole('button', { name: (/submit/g) });",
			errors: [error(1, 37, 46)],
			output: "screen.getByRole('button', { name: (/submit/) });",
		},
		{
			name: 'hoisted regex variable declared after the use (resolved through its binding)',
			code: 'function f() {\n  screen.getByText(r);\n}\nconst r = /a/g;',
			errors: [error(2, 20, 21)],
			output: 'function f() {\n  screen.getByText(r);\n}\nconst r = /a/;',
		},
		{
			name: 'parenthesised regex variable initialiser',
			code: 'const r = (/a/g);\nscreen.getByText(r);',
			errors: [error(2, 18, 19)],
			output: 'const r = (/a/);\nscreen.getByText(r);',
		},
	],
});
