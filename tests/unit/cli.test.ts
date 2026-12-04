import { describe, expect, it } from 'vitest';
import { migrateComments } from '../../src/cli/comments.ts';
import { buildConfiguredModule } from '../../src/cli/migrate.ts';

const P = 'lint/plugin/biome-plugin-testing-library';

describe('migrateComments', () => {
	it('rewrites eslint-disable-next-line with the description as reason', () => {
		const src = [
			'test("x", () => {',
			'  // eslint-disable-next-line testing-library/no-node-access -- legacy DOM',
			'  container.firstChild;',
			'});',
			'',
		].join('\n');
		const r = migrateComments(src);
		expect(r.changed).toBe(1);
		expect(r.code).toBe(
			[
				'test("x", () => {',
				`  // biome-ignore ${P}/noNodeAccess: legacy DOM`,
				'  container.firstChild;',
				'});',
				'',
			].join('\n'),
		);
	});

	it('keeps non-testing-library rules in the eslint comment, below biome-ignore', () => {
		const src = '// eslint-disable-next-line testing-library/no-debugging-utils, no-console\ndebug();';
		expect(migrateComments(src, { mode: 'configured' }).code).toBe(
			'// biome-ignore lint/plugin/noDebuggingUtils: migrated from eslint-disable\n// eslint-disable-next-line no-console\ndebug();',
		);
	});

	it('moves eslint-disable-line above the line', () => {
		const src = '  await screen.getByText("x"); // eslint-disable-line testing-library/no-await-sync-queries';
		expect(migrateComments(src).code).toBe(
			`  // biome-ignore ${P}/noAwaitSyncQueries: migrated from eslint-disable\n  await screen.getByText("x");`,
		);
	});

	it('uses biome-ignore-all for file-level disables and start/end for ranges', () => {
		const src = [
			'/* eslint-disable testing-library/no-container */',
			'import x from "y";',
			'/* eslint-disable testing-library/no-node-access */',
			'a();',
			'/* eslint-enable testing-library/no-node-access */',
			'',
		].join('\n');
		expect(migrateComments(src).code).toBe(
			[
				`// biome-ignore-all ${P}/noContainer: migrated from eslint-disable`,
				'import x from "y";',
				`// biome-ignore-start ${P}/noNodeAccess: migrated from eslint-disable`,
				'a();',
				`// biome-ignore-end ${P}/noNodeAccess: migrated from eslint-disable`,
				'',
			].join('\n'),
		);
	});

	it('closes an unterminated mid-file range at the end of the file', () => {
		const src = 'a();\n// eslint-disable testing-library/no-container\nb();\n';
		expect(migrateComments(src).code).toBe(
			`a();\n// biome-ignore-start ${P}/noContainer: migrated from eslint-disable\nb();\n// biome-ignore-end ${P}/noContainer: migrated from eslint-disable\n`,
		);
	});

	it('names preset variants in package mode', () => {
		const src = '// eslint-disable-next-line testing-library/no-dom-import\nimport "@testing-library/dom";';
		expect(migrateComments(src, { preset: 'react' }).code).toContain(`${P}/noDomImport.react:`);
		expect(migrateComments(src, { preset: 'vue', mode: 'configured' }).code).toContain('lint/plugin/noDomImport:');
	});

	it('leaves unrelated and rule-less directives alone, with a warning for the latter', () => {
		const src = '// eslint-disable-next-line no-console\n/* eslint-disable */\nfoo();';
		const r = migrateComments(src);
		expect(r.code).toBe(src);
		expect(r.changed).toBe(0);
		expect(r.warnings).toHaveLength(1);
	});

	it('warns about unknown testing-library rules', () => {
		const r = migrateComments('// eslint-disable-next-line testing-library/not-a-rule\nx();');
		expect(r.changed).toBe(0);
		expect(r.warnings[0]).toMatch(/unknown rule/);
	});

	it('preserves CRLF line endings', () => {
		const r = migrateComments('// eslint-disable-next-line testing-library/no-container\r\nx();\r\n');
		expect(r.code).toBe(`// biome-ignore ${P}/noContainer: migrated from eslint-disable\r\nx();\r\n`);
	});
});

describe('buildConfiguredModule', () => {
	it('exports enabled testing-library rules with options and settings', () => {
		const r = buildConfiguredModule(
			{
				rules: {
					'testing-library/no-node-access': [2, { allowContainerFirstChild: true }],
					'testing-library/no-debugging-utils': 'warn',
					'testing-library/no-container': 'off',
					'testing-library/nope': 'error',
					'no-console': 'error',
				},
				settings: { 'testing-library/utils-module': 'test-utils', 'testing-library/bogus': 1 },
			},
			'./node_modules/biome-plugin-testing-library/dist/factory.js',
		);
		expect(r.exports).toEqual(['noDebuggingUtils', 'noNodeAccess']);
		expect(r.warnings).toEqual([
			'unknown rule testing-library/nope skipped',
			'unknown setting testing-library/bogus skipped',
		]);
		expect(r.source).toContain(
			"import { createRules } from './node_modules/biome-plugin-testing-library/dist/factory.js';",
		);
		expect(r.source).toContain('export const {\n\tnoDebuggingUtils,\n\tnoNodeAccess,\n} = createRules({');
		expect(r.source).toContain('"no-node-access": [\n\t\t\t2,');
		expect(r.source).toContain('"testing-library/utils-module": "test-utils"');
	});
});
