import rule from '../../src/rules/prefer-user-event-setup.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const IMPORT = "import userEvent from '@testing-library/user-event';\n";
const prefer = (method: string, line: number, column: number, endLine: number, endColumn: number) => ({
	messageId: 'preferUserEventSetup',
	data: { method },
	line,
	column,
	endLine,
	endColumn,
});

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'script source (require) is not tracked (like upstream, imports only)',
			filename: 'MyComponent.test.cjs',
			code: "const userEvent = require('@testing-library/user-event');\nuserEvent.click(element);",
		},
		{
			name: 'shadowed `userEvent` parameter is not the import (improvement)',
			code: `${IMPORT}async function run(userEvent) {\n  await userEvent.click(element);\n}`,
		},
		{
			name: 'setup instance chained call',
			code: `${IMPORT}await userEvent.setup().click(element);`,
		},
		{
			name: 'named export other than userEvent',
			code: "import { other } from '@testing-library/user-event';\nother.click(element);",
		},
	],
	invalid: [
		{
			name: 'parenthesised and TS-wrapped import (improvement)',
			code: `${IMPORT}await (userEvent as any).click(element);`,
			errors: [prefer('click', 2, 7, 2, 31)],
		},
		{
			name: 'optional chaining',
			code: `${IMPORT}await userEvent?.click(element);`,
			errors: [prefer('click', 2, 7, 2, 23)],
		},
		{
			name: 'parenthesised callee',
			code: `${IMPORT}await (userEvent.type)(input, 'a');`,
			errors: [prefer('type', 2, 8, 2, 22)],
		},
		{
			name: 'comment inside the callee',
			code: `${IMPORT}await userEvent /* direct */ .hover(element);`,
			errors: [prefer('hover', 2, 7, 2, 36)],
		},
		{
			name: 'renamed named import (improvement: upstream matches the name `userEvent`)',
			code: "import { userEvent as ue } from '@testing-library/user-event';\nue.click(element);",
			errors: [prefer('click', 2, 1, 2, 9)],
		},
	],
});
