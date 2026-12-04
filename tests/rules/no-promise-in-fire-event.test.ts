import rule from '../../src/rules/no-promise-in-fire-event.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const ERR = 'noPromiseInFireEvent';

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'fireEvent method outside a call',
			code: "import * as rtl from '@testing-library/react';\nconst f = rtl.fireEvent.click;",
		},
		{
			name: 'call argument without an identifier, no argument',
			code: "import { fireEvent } from '@testing-library/react';\nfireEvent.click((a || b)());\nfireEvent.click();",
		},
		{
			name: 'shadowed binding (parameter) is not followed',
			code: "const p = screen.findByRole('a');\nfunction f(p) { fireEvent.click(p); }",
		},
		{
			name: 'TS wrapper around the argument (upstream sees a TSAsExpression)',
			code: "fireEvent.click(screen.findByRole('a') as any);",
		},
		{
			name: 'cyclic var initializers do not recurse forever',
			code: 'var a = b, b = a;\nfireEvent.click(a);',
		},
		{
			name: 'awaited inside parentheses',
			code: "async () => { fireEvent.click((await screen.findByRole('a'))); }",
		},
	],
	invalid: [
		{
			name: 'script source (require) in a .cjs file',
			filename: 'MyComponent.test.cjs',
			code: "const { fireEvent } = require('@testing-library/react');\nfireEvent.click(new Promise(() => {}));",
			errors: [{ messageId: ERR, line: 2, column: 17, endLine: 2, endColumn: 38 }],
		},
		{
			name: 'parenthesised argument (range excludes parentheses)',
			code: "fireEvent.click((findByText('a')));",
			errors: [{ messageId: ERR, line: 1, column: 18, endLine: 1, endColumn: 33 }],
		},
		{
			name: 'optional chaining',
			code: "fireEvent?.click(screen?.findByRole('a'));",
			errors: [{ messageId: ERR, line: 1, column: 18, endLine: 1, endColumn: 41 }],
		},
		{
			name: 'hoisted function using a later declaration',
			code: "function t() { fireEvent.click(p); }\nconst p = screen.findByRole('a');",
			errors: [{ messageId: ERR, line: 1, column: 32, endLine: 1, endColumn: 33 }],
		},
		{
			name: 'destructured declaration with a promise initializer',
			code: "const { a } = findByText('x');\nfireEvent.click(a);",
			errors: [{ messageId: ERR, line: 2, column: 17, endLine: 2, endColumn: 18 }],
		},
		{
			name: 'chained variables report the innermost reference (like upstream)',
			code: "const a = findByText('x');\nconst b = a;\nfireEvent.click(b);",
			errors: [{ messageId: ERR, line: 2, column: 11, endLine: 2, endColumn: 12 }],
		},
		{
			name: 'fireEvent called directly',
			code: "import { fireEvent } from '@testing-library/react';\nfireEvent(findByText('a'), new Event('click'));",
			errors: [{ messageId: ERR, line: 2, column: 11, endLine: 2, endColumn: 26 }],
		},
	],
});
