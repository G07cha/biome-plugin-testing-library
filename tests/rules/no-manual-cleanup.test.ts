import rule from '../../src/rules/no-manual-cleanup.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'shadowed default import binding',
			code: "import utils from '@testing-library/react';\nfunction f(utils) { utils.cleanup(); }",
		},
		{
			name: 'computed string property (not an identifier, like upstream)',
			code: "import utils from '@testing-library/react';\nutils['cleanup']();",
		},
		{
			name: 'TS wrapper around the namespace object (upstream parent is the TS node)',
			code: "import utils from '@testing-library/react';\n(utils as any).cleanup();",
		},
		{
			name: 'string imported name',
			code: 'import { "cleanup" as c } from "@testing-library/react";',
		},
	],
	invalid: [
		{
			name: 'script source (require) in a .cjs file',
			filename: 'MyComponent.test.cjs',
			code: "const { render, cleanup: c } = require('@testing-library/react');",
			errors: [{ messageId: 'noManualCleanup', line: 1, column: 17, endLine: 1, endColumn: 27 }],
		},
		{
			name: 'parenthesised object and optional chaining',
			code: "import utils from '@testing-library/vue';\n(utils)?.cleanup();",
			errors: [{ messageId: 'noManualCleanup', line: 2, column: 10, endLine: 2, endColumn: 17 }],
		},
		{
			name: 'usage before the (hoisted) import',
			code: "afterEach(() => utils.cleanup());\nimport utils from '@testing-library/react';",
			errors: [{ messageId: 'noManualCleanup', line: 1, column: 23, endLine: 1, endColumn: 30 }],
		},
		{
			name: 'computed identifier key in a require pattern',
			code: "const { [cleanup]: c } = require('@testing-library/react');",
			errors: [{ messageId: 'noManualCleanup', line: 1, column: 9, endLine: 1, endColumn: 21 }],
		},
		{
			name: 'type-only specifier still reported',
			code: "import { type cleanup, render } from '@testing-library/react';",
			errors: [{ messageId: 'noManualCleanup', line: 1, column: 10, endLine: 1, endColumn: 22 }],
		},
	],
});
