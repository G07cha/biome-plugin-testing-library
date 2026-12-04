// Per-rule lint time on the benchmark corpus (diagnostic tool for the perf budget).
// Usage: node tools/bench-rules.ts [--files=20]
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO } from '../tests/harness/harness.ts';
import { testFile } from './bench-corpus.ts';

const FILES = Number(process.argv.find((a) => a.startsWith('--files='))?.split('=')[1] ?? 20);
const BIOME = join(REPO, 'node_modules/.bin/biome');
const PKG = 'biome-plugin-testing-library';
const dir = mkdtempSync(join(tmpdir(), 'tl-bench-rules-'));
try {
	mkdirSync(join(dir, 'src'));
	mkdirSync(join(dir, 'node_modules'));
	symlinkSync(REPO, join(dir, 'node_modules', PKG));
	for (let n = 0; n < FILES; n++) writeFileSync(join(dir, 'src', `F${n}.test.tsx`), testFile(n));
	const time = (plugins: string[]) => {
		writeFileSync(join(dir, 'biome.json'), JSON.stringify({ root: true, plugins }));
		const runs = [0, 1, 2].map(() => {
			const r = spawnSync(BIOME, ['lint', 'src', '--max-diagnostics=0'], { cwd: dir, encoding: 'utf8' });
			const out = r.stdout + r.stderr;
			const m = /in ([\d.]+)(ms|s|µs)/.exec(out);
			if (!m) throw new Error(out);
			return Number(m[1]) * (m[2] === 's' ? 1000 : m[2] === 'µs' ? 0.001 : 1);
		});
		return runs.sort((a, b) => a - b)[1]!;
	};
	const base = time([]);
	const manifest = JSON.parse(readFileSync(join(REPO, 'biome-manifest.json'), 'utf8'));
	const rows = (manifest.plugins.presets.react as string[]).map((r) => [r, time([`${PKG}/${r}`]) - base] as const);
	rows.sort((a, b) => b[1] - a[1]);
	for (const [r, ms] of rows) console.log(`${r.padEnd(32)} ${(ms / FILES).toFixed(2)} ms/file`);
	console.log(
		`${'(sum)'.padEnd(32)} ${(rows.reduce((s, [, ms]) => s + ms, 0) / FILES).toFixed(2)} ms/file; baseline ${(base / FILES).toFixed(2)} ms/file`,
	);
} finally {
	rmSync(dir, { recursive: true, force: true });
}
