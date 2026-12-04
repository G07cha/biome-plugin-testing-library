import rule from '../../src/rules/prefer-user-event.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const ID = 'preferUserEvent';
const CLICK = {
	userEventMethods: 'userEvent.click, userEvent.type, userEvent.selectOptions, or userEvent.deselectOptions',
	fireEventMethod: 'click',
};

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'TS-wrapped fireEvent object (upstream parent is the TS node)',
			code: "import { fireEvent } from '@testing-library/react';\n(fireEvent as any).click(el);",
		},
		{
			name: 'createEvent variable shadowed by a parameter is not followed',
			code: "import { fireEvent, createEvent } from '@testing-library/react';\nconst evt = createEvent.click(el);\nfunction f(evt) { fireEvent(el, evt); }",
		},
		{
			name: 'allowed method through a createEvent variable',
			code: "import { fireEvent, createEvent } from '@testing-library/react';\nconst evt = createEvent('click', el);\nfireEvent(el, evt);",
			options: [{ allowedMethods: ['click'] }],
		},
		{
			name: 'fireEvent method outside a call or behind wrappers upstream does not climb through',
			code: `import { fireEvent } from '@testing-library/react';\nconst f = fireEvent.click;\nfireEvent.click!(el);\n(fireEvent.click as any)(el);\nact(() => fireEvent.click);\nfoo({ a: fireEvent.click });\nfoo(function () { return fireEvent.click; });\n\`\${fireEvent.click}\`(el);\nfoo(\`\${fireEvent.click}\`);\nfoo([fireEvent.click]);\n[fireEvent.click][0](el);`,
		},
		{
			name: 'wildcard fireEvent members outside a call',
			code: "import * as rtl from '@testing-library/react';\nconst f = rtl.fireEvent.click;\nconst g = rtl.fireEvent;\nfoo(() => {\n  const h = rtl.fireEvent.click;\n});",
		},
		{
			name: 'createEvent with a non-identifier member or a non-literal event name',
			code: "import { fireEvent, createEvent } from '@testing-library/react';\nfireEvent(el, createEvent(`click`, el));\nfireEvent(el, createEvent['click'](el));\nconst t = createEvent(type, el);\nfireEvent(el, t);",
		},
		{
			name: 'event variable not initialised by createEvent, or undeclared',
			code: "import { fireEvent } from '@testing-library/react';\nconst n = new Event('click');\nfireEvent(el, n);\nconst m = foo();\nfireEvent(el, m);\nfireEvent(el, undeclared);",
		},
		{
			name: 'computed string member is not an identifier (like upstream)',
			code: "import { fireEvent } from '@testing-library/react';\nfireEvent['click'](el);",
		},
	],
	invalid: [
		{
			name: 'script source (require) in a .cjs file',
			filename: 'MyComponent.test.cjs',
			code: "const { fireEvent } = require('@testing-library/react');\nfireEvent.click(el);",
			errors: [{ messageId: ID, data: CLICK, line: 2, column: 1, endLine: 2, endColumn: 16 }],
		},
		{
			name: 'parenthesised callee reports the inner member',
			code: "import { fireEvent } from '@testing-library/react';\n(fireEvent.click)(el);",
			errors: [{ messageId: ID, data: CLICK, line: 2, column: 2, endLine: 2, endColumn: 17 }],
		},
		{
			name: 'optional chaining',
			code: "import { fireEvent } from '@testing-library/react';\nfireEvent?.click(el);\nfireEvent.click?.(el);",
			errors: [
				{ messageId: ID, data: CLICK, line: 2, column: 1, endLine: 2, endColumn: 17 },
				{ messageId: ID, data: CLICK, line: 3, column: 1, endLine: 3, endColumn: 16 },
			],
		},
		{
			name: 'createEvent variable declared after its use (resolved through the binding)',
			code: "import { fireEvent, createEvent } from '@testing-library/react';\ntest('x', () => { fireEvent(el, evt); });\nconst evt = createEvent.click(el);",
			errors: [{ messageId: ID, data: CLICK, line: 2, column: 19, endLine: 2, endColumn: 28 }],
		},
		{
			name: 'fireEvent method passed to another call reports that call (upstream)',
			code: "import { fireEvent } from '@testing-library/react';\nfoo(fireEvent.click, 1);",
			errors: [{ messageId: ID, data: CLICK, line: 2, column: 1, endLine: 2, endColumn: 4 }],
		},
		{
			name: 'fireEvent method passed to a call whose callee is a call reports that callee (upstream)',
			code: "import { fireEvent } from '@testing-library/react';\nfoo()(fireEvent.click);",
			errors: [{ messageId: ID, data: CLICK, line: 2, column: 1, endLine: 2, endColumn: 6 }],
		},
		{
			name: 'createEvent with a computed identifier member, inline and through a variable',
			code: "import { fireEvent, createEvent } from '@testing-library/react';\nfireEvent(el, createEvent[click](el));\nconst k = createEvent[click](el);\nfireEvent(el, k);",
			errors: [
				{ messageId: ID, data: CLICK, line: 2, column: 1, endLine: 2, endColumn: 10 },
				{ messageId: ID, data: CLICK, line: 4, column: 1, endLine: 4, endColumn: 10 },
			],
		},
		{
			name: 'createEvent variable with a non-identifier member falls back to the first argument (upstream)',
			code: "import { fireEvent, createEvent } from '@testing-library/react';\nconst e = createEvent['x']('click');\nfireEvent(el, e);",
			errors: [{ messageId: ID, data: CLICK, line: 3, column: 1, endLine: 3, endColumn: 10 }],
		},
		{
			name: 'createEvent variable with a parenthesised initializer',
			code: "import { fireEvent, createEvent } from '@testing-library/react';\nconst evt = (createEvent('click', el));\nfireEvent(el, evt);",
			errors: [{ messageId: ID, data: CLICK, line: 3, column: 1, endLine: 3, endColumn: 10 }],
		},
	],
});
