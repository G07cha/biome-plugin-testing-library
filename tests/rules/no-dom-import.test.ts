import rule from '../../src/rules/no-dom-import.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const error = (module: string, line: number, column: number, endLine: number, endColumn: number) => ({
	messageId: 'noDomImportFramework',
	data: { module },
	line,
	column,
	endLine,
	endColumn,
});

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{ name: 'framework module', code: "import { screen } from '@testing-library/react';" },
		{ name: 'require of a framework module', code: "const { screen } = require('@testing-library/vue');" },
		{ name: 'dynamic import is not an import declaration', code: "const dom = import('@testing-library/dom');" },
	],
	invalid: [
		{
			name: 'script source (require), double quotes kept',
			code: 'const { screen } = require("@testing-library/dom");',
			options: ['react'],
			errors: [error('@testing-library/react', 1, 20, 1, 51)],
			output: 'const { screen } = require("@testing-library/react");',
		},
		{
			name: 'parenthesised require argument',
			code: "const dtl = require(('dom-testing-library'));",
			options: ['vue'],
			errors: [error('vue-testing-library', 1, 13, 1, 45)],
			output: "const dtl = require(('vue-testing-library'));",
		},
		{
			name: 'type-only import with comments',
			code: "import type { Screen } /* a */ from /* b */ '@testing-library/dom' /* c */;",
			options: ['angular'],
			errors: [error('@testing-library/angular', 1, 1, 1, 76)],
			output: "import type { Screen } /* a */ from /* b */ '@testing-library/angular' /* c */;",
		},
		{
			name: 'side-effect import',
			code: "import '@testing-library/dom';",
			options: ['marko'],
			errors: [error('@marko/testing-library', 1, 1, 1, 31)],
			output: "import '@marko/testing-library';",
		},
		{
			name: 'no framework option: no fix',
			code: "import {\n  screen,\n} from 'dom-testing-library'",
			errors: [{ messageId: 'noDomImport', line: 1, column: 1, endLine: 3, endColumn: 29 }],
			output: null,
		},
	],
});
