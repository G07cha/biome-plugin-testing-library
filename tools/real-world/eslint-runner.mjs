// Runs upstream eslint-plugin-testing-library (from its source checkout) on a file list,
// with the same configuration as upstream's eslint-remote-tester setup (all rules on).
// Usage: node eslint-runner.mjs <upstreamDir> <workspaceDir> <files.json> <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [upstreamDir, workspace, filesJson, outJson] = process.argv.slice(2);
const req = createRequire(join(upstreamDir, 'package.json'));
const { ESLint } = req('eslint');
const { parser } = req('typescript-eslint');
const { createJiti } = await import(pathToFileURL(req.resolve('jiti')).href);
const jiti = createJiti(pathToFileURL(join(upstreamDir, 'package.json')).href);
const mod = await jiti.import(join(upstreamDir, 'src/index.ts'));
const plugin = mod.default ?? mod;

export const TEST_ID_PATTERN = '^{fileName}(__([A-Z]+[a-z]_?)+)_$';

const eslint = new ESLint({
	cwd: workspace,
	overrideConfigFile: true,
	// Biome does not read eslint-disable comments, so ESLint must not honour them either.
	allowInlineConfig: false,
	overrideConfig: [
		{
			files: ['**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}'],
			plugins: { 'testing-library': plugin },
			rules: {
				...Object.fromEntries(Object.keys(plugin.rules).map((r) => [`testing-library/${r}`, 'error'])),
				'testing-library/consistent-data-testid': ['error', { testIdPattern: TEST_ID_PATTERN }],
			},
		},
		{ languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } } },
	],
});

const files = JSON.parse(readFileSync(filesJson, 'utf8'));
const out = [];
const BATCH = 200;
for (let i = 0; i < files.length; i += BATCH) {
	const results = await eslint.lintFiles(files.slice(i, i + BATCH).map((f) => join(workspace, f)));
	for (const r of results) {
		const file = r.filePath.slice(workspace.length + 1);
		for (const m of r.messages) {
			if (!m.fatal && !m.ruleId?.startsWith('testing-library/')) continue;
			out.push({
				file,
				rule: m.ruleId ? m.ruleId.replace(/^testing-library\//, '') : null,
				line: m.line,
				column: m.column,
				fatal: !!m.fatal,
				message: m.message,
			});
		}
	}
}
writeFileSync(outJson, JSON.stringify(out));
