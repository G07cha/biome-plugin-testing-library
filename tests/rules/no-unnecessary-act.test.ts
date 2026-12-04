import rule from '../../src/rules/no-unnecessary-act.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const UTIL = 'noUnnecessaryActTestingLibraryUtil';
const EMPTY = 'noUnnecessaryActEmptyFunction';

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'shadowed user-event instance (parameter) is not followed',
			code: "import userEvent from '@testing-library/user-event';\nimport { act } from '@testing-library/react';\nconst user = userEvent.setup();\nfunction f(user) { act(() => { user.click(b); }); }",
		},
		{
			name: 'directive prologue makes the callback non-empty',
			code: "import { act } from '@testing-library/react';\nact(() => { 'use strict'; });",
		},
		{
			name: 'TS wrapper around the callback (upstream parent is the TS node)',
			code: "import { act } from '@testing-library/react';\nact((() => {}) as any);",
		},
		{
			name: 'setup() from a namespace import is not an instance (like upstream)',
			code: "import * as ue from '@testing-library/user-event';\nimport { act } from '@testing-library/react';\nconst user = ue.setup();\nact(() => { user.click(b); });",
		},
		{
			name: 'statements without a Testing Library call, and non-instance user-event-like objects (strict)',
			code: "import { act } from '@testing-library/react';\nimport userEvent from '@testing-library/user-event';\nact(() => { return; });\nact(() => { let x; });\nact(() => { if (x) {} });\nact(() => (a || b)());\nact(() => { this.user.click(); });\nconst u1 = userEvent;\nact(() => { u1.click(); });\nconst u2 = userEvent.create();\nact(() => { u2.click(); });\nconst u3 = foo.setup();\nact(() => { u3.click(); });\nconst lib = {};\nconst u4 = lib.setup();\nact(() => { u4.click(); });",
		},
		{
			name: 'non-instance user-event-like objects are non Testing Library calls (non-strict)',
			options: [{ isStrict: false }],
			code: "import { act } from '@testing-library/react';\nimport userEvent from '@testing-library/user-event';\nact(() => { this.user.click(); });\nconst u1 = userEvent;\nact(() => { u1.click(); });\nconst u2 = userEvent.create();\nact(() => { u2.click(); });\nconst u3 = foo.setup();\nact(() => { u3.click(); });",
		},
	],
	invalid: [
		{
			name: 'callbacks without any call, and a user-event instance call (non-strict)',
			options: [{ isStrict: false }],
			code: "import { act } from '@testing-library/react';\nimport userEvent from '@testing-library/user-event';\nact(() => { return; });\nact(() => { let x; });\nact(() => { if (x) {} });\nact(() => { 'use strict'; });\nconst u5 = userEvent.setup();\nact(() => { u5.click(); });",
			errors: [
				{ messageId: UTIL, line: 3, column: 1, endLine: 3, endColumn: 4 },
				{ messageId: UTIL, line: 4, column: 1, endLine: 4, endColumn: 4 },
				{ messageId: UTIL, line: 5, column: 1, endLine: 5, endColumn: 4 },
				{ messageId: UTIL, line: 6, column: 1, endLine: 6, endColumn: 4 },
				{ messageId: UTIL, line: 8, column: 1, endLine: 8, endColumn: 4 },
			],
		},
		{
			name: 'script source (require) in a .cjs file',
			filename: 'MyComponent.test.cjs',
			code: "const { act } = require('@testing-library/react');\nact(() => {});",
			errors: [{ messageId: EMPTY, line: 2, column: 1, endLine: 2, endColumn: 4 }],
		},
		{
			name: 'parenthesised callback and implicit return',
			code: "import { act, screen } from '@testing-library/react';\nact((() => {}));\nact(() => (screen.getByText('a')));",
			errors: [
				{ messageId: EMPTY, line: 2, column: 1, endLine: 2, endColumn: 4 },
				{ messageId: UTIL, line: 3, column: 1, endLine: 3, endColumn: 4 },
			],
		},
		{
			name: 'optional call of act',
			code: "import { act } from '@testing-library/react';\nact?.(function () {});",
			errors: [{ messageId: EMPTY, line: 2, column: 1, endLine: 2, endColumn: 4 }],
		},
		{
			name: 'user-event instance declared after its use',
			code: "import userEvent from '@testing-library/user-event';\nimport { act } from '@testing-library/react';\ntest('x', async () => {\n  await act(async () => { await user.click(b); });\n});\nconst user = userEvent.setup();",
			errors: [{ messageId: UTIL, line: 4, column: 9, endLine: 4, endColumn: 12 }],
		},
		{
			name: 'user-event instance from a destructured require',
			filename: 'MyComponent.test.cjs',
			code: "const { setup } = require('@testing-library/user-event');\nconst { act } = require('@testing-library/react');\nconst user = setup();\nact(() => { user.type(input, 'a'); });",
			errors: [{ messageId: UTIL, line: 4, column: 1, endLine: 4, endColumn: 4 }],
		},
	],
});
