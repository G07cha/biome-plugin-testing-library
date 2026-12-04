import rule from '../../src/rules/no-debugging-utils.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const ERR = 'noDebug';
const UTILS_MODULE = { 'testing-library/utils-module': 'test-utils' };

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'shadowed destructured debug (parameter) is not the render result',
			settings: UTILS_MODULE,
			code: "import { render } from 'test-utils';\nconst { debug } = render(x);\nfunction f(debug) { debug(); }",
		},
		{
			name: 'member call with the same name as a destructured debug',
			settings: UTILS_MODULE,
			code: "import { render } from 'test-utils';\nconst { debug } = render(x);\nfoo.debug();",
		},
		{
			name: 'TS wrapper around the render result (upstream has no reference identifier)',
			code: 'const utils = render(x);\n(utils as any).debug();',
		},
		{
			name: 'console-derived variable called directly',
			code: 'const { debug: d } = console;\nd();',
		},
	],
	invalid: [
		{
			name: 'script source (require) in a .cjs file',
			filename: 'MyComponent.test.cjs',
			code: "const { screen } = require('@testing-library/react');\nscreen.debug();",
			errors: [{ messageId: ERR, line: 2, column: 8, endLine: 2, endColumn: 13 }],
		},
		{
			name: 'parenthesised render result and optional chaining',
			settings: UTILS_MODULE,
			code: "import { render } from 'test-utils';\nconst utils = render(x);\n(utils)?.debug();",
			errors: [{ messageId: ERR, line: 3, column: 10, endLine: 3, endColumn: 15 }],
		},
		{
			name: 'render wrapper declared after its use (hoisted function)',
			settings: UTILS_MODULE,
			code: "import { render } from 'test-utils';\nconst utils = setup();\nutils.debug();\nfunction setup() { return render(x); }",
			errors: [{ messageId: ERR, line: 3, column: 7, endLine: 3, endColumn: 12 }],
		},
		{
			name: 'a same-named console variable in another scope does not hide the render debug',
			settings: UTILS_MODULE,
			code: "import { render } from 'test-utils';\nfunction g() { const { debug } = console; debug(); }\nconst { debug } = render(x);\ndebug();",
			errors: [{ messageId: ERR, line: 4, column: 1, endLine: 4, endColumn: 6 }],
		},
		{
			name: 'empty options object keeps the defaults',
			options: [{}],
			code: "import { screen } from '@testing-library/dom';\nscreen.logTestingPlaygroundURL();",
			errors: [{ messageId: ERR, line: 2, column: 8, endLine: 2, endColumn: 31 }],
		},
	],
});
