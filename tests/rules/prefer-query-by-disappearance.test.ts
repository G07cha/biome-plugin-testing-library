import rule from '../../src/rules/prefer-query-by-disappearance.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const RTL = "import { screen, waitForElementToBeRemoved } from '@testing-library/react';\n";
const err = (line: number, column: number, length = 'getByText'.length) => ({
	messageId: 'preferQueryByDisappearance',
	line,
	column,
	endLine: line,
	endColumn: column + length,
});

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'script source: queryBy* via require',
			code: "const { screen, waitForElementToBeRemoved } = require('@testing-library/react');\nawait waitForElementToBeRemoved(() => screen.queryByText('a'));",
		},
		{
			name: 'callees without a query identifier, non-call statements and no argument',
			code: `${RTL}class A {\n  #getByText() {}\n  async m() {\n    await waitForElementToBeRemoved(() => this.#getByText('a'));\n  }\n}\nawait waitForElementToBeRemoved(() => screen['getByText']('a'));\nawait waitForElementToBeRemoved(() => (a || b)());\nawait waitForElementToBeRemoved(function () {\n  const el = screen.getByText('a');\n  return el;\n});\nawait waitForElementToBeRemoved(() => {\n  return (a || b)();\n});\nawait waitForElementToBeRemoved();`,
		},
		{
			name: 'TS-wrapped implicit return is not a call expression',
			code: `${RTL}await waitForElementToBeRemoved(() => screen.getByText('a') as HTMLElement);`,
		},
		{
			name: 'namespace member call is not detected (upstream checks the chain root)',
			code: "import * as rtl from '@testing-library/react';\nawait rtl.waitForElementToBeRemoved(() => rtl.screen.getByText('a'));",
		},
	],
	invalid: [
		{
			name: 'computed identifier property (ESTree Identifier property)',
			code: `${RTL}await waitForElementToBeRemoved(() => screen[getByText]('a'));`,
			errors: [err(2, 46)],
		},
		{
			name: 'script source: getBy* via require',
			code: "const { screen, waitForElementToBeRemoved } = require('@testing-library/react');\nawait waitForElementToBeRemoved(() => screen.getByText('a'));",
			errors: [err(2, 46)],
		},
		{
			name: 'parenthesised arrow body',
			code: `${RTL}await waitForElementToBeRemoved(() => (screen.getByText('a')));`,
			errors: [err(2, 47)],
		},
		{
			name: 'parenthesised non-callback argument',
			code: `${RTL}await waitForElementToBeRemoved((screen.findByText('a')));`,
			errors: [err(2, 41, 'findByText'.length)],
		},
		{
			name: 'optional chaining',
			code: `${RTL}await waitForElementToBeRemoved(() => screen?.getByText('a'));`,
			errors: [err(2, 47)],
		},
		{
			name: 'only the first violating statement of a callback body is reported',
			code: `${RTL}await waitForElementToBeRemoved(function () {\n  screen.getByText('a');\n  return screen.getByText('b');\n});`,
			errors: [err(3, 10)],
		},
		{
			name: 'comment inside the callback',
			code: `${RTL}await waitForElementToBeRemoved(() => {\n  // still there\n  return screen /* x */ .getByRole('a');\n});`,
			errors: [err(4, 26, 'getByRole'.length)],
		},
	],
});
