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
			name: 'createEvent variable with a parenthesised initializer',
			code: "import { fireEvent, createEvent } from '@testing-library/react';\nconst evt = (createEvent('click', el));\nfireEvent(el, evt);",
			errors: [{ messageId: ID, data: CLICK, line: 3, column: 1, endLine: 3, endColumn: 10 }],
		},
	],
});
