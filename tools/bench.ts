// Performance budget (§4.8): lint time with the `react` preset ≤ 1.5× the lint time without
// the plugin, on a generated corpus of 100 × ~300-line React Testing Library test files.
// Usage: node tools/bench.ts [--files=100] [--runs=5] [--budget=1.5] [--no-gate]
// Requires `pnpm build` (uses dist/ through a node_modules link, like an installed package).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { REPO } from '../tests/harness/harness.ts';
import { testFile } from './bench-corpus.ts';

const arg = (name: string, fallback: number) =>
	Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback);
const FILES = arg('files', 100);
const RUNS = arg('runs', 5);
const BUDGET = arg('budget', 1.5);
const BIOME = join(REPO, 'node_modules/.bin/biome');
const PKG = 'biome-plugin-testing-library';

function lintTime(dir: string): number {
	const times: number[] = [];
	for (let r = 0; r < RUNS + 1; r++) {
		const t = performance.now();
		try {
			execFileSync(BIOME, ['lint', 'src', '--max-diagnostics=0'], { cwd: dir, stdio: 'pipe' });
		} catch (e) {
			// diagnostics make biome exit non-zero; a crash has no "Checked" summary
			const out = String((e as { stdout?: Buffer }).stdout ?? '') + String((e as { stderr?: Buffer }).stderr ?? '');
			if (!/Checked \d+ files?/.test(out)) throw new Error(`biome failed:\n${out}`);
		}
		if (r > 0) times.push(performance.now() - t); // first run warms caches
	}
	times.sort((a, b) => a - b);
	return times[Math.floor(times.length / 2)]!;
}

const dir = mkdtempSync(join(tmpdir(), 'tl-bench-'));
try {
	mkdirSync(join(dir, 'src'));
	mkdirSync(join(dir, 'node_modules'));
	symlinkSync(REPO, join(dir, 'node_modules', PKG));
	for (let n = 0; n < FILES; n++) writeFileSync(join(dir, 'src', `Feature${n}.test.tsx`), testFile(n));

	const config = (plugins: unknown[]) =>
		writeFileSync(
			join(dir, 'biome.json'),
			JSON.stringify({ root: true, linter: { rules: { preset: 'recommended' } }, plugins }),
		);

	config([]);
	const base = lintTime(dir);
	config([`${PKG}/presets/react`]);
	const preset = lintTime(dir);
	const manifest = JSON.parse(readFileSync(join(REPO, 'biome-manifest.json'), 'utf8'));
	const exports = [...new Set((manifest.plugins.presets.react as string[]).map((n) => n.split('.')[0]))];
	writeFileSync(
		join(dir, 'testing-library.biome.js'),
		`import { createRules } from './node_modules/${PKG}/dist/factory.js';\nexport const { ${exports.join(', ')} } = createRules({ preset: 'react' });\n`,
	);
	config(['./testing-library.biome.js']);
	const configured = lintTime(dir);

	const result = {
		files: FILES,
		runs: RUNS,
		baselineMs: Math.round(base),
		presetMs: Math.round(preset),
		configuredMs: Math.round(configured),
		presetRatio: +(preset / base).toFixed(2),
		configuredRatio: +(configured / base).toFixed(2),
		budget: BUDGET,
	};
	console.log(JSON.stringify(result));
	if (!process.argv.includes('--no-gate') && result.presetRatio > BUDGET) {
		console.error(`performance budget exceeded: react preset ${result.presetRatio}× > ${BUDGET}×`);
		process.exitCode = 1;
	}
} finally {
	rmSync(dir, { recursive: true, force: true });
}
