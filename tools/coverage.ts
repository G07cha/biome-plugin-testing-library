// Coverage gate (§7.6, Phase 7). Runs the whole vitest suite with TL_COVERAGE=1:
// - inside Biome: instrumented bundle, hits from every harness run → coverage/biome
// - Node: vitest istanbul provider over src → coverage/node
// then merges both into coverage/ and fails below the upstream baseline (COVERAGE_GATE).
// Flags: --report-only (re-merge the previous run), --no-gate.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { COVERAGE_GATE, writeMergedReport } from '../tests/harness/coverage.ts';
import { REPO } from '../tests/harness/harness.ts';

if (!process.argv.includes('--report-only')) {
	execFileSync('npx', ['vitest', 'run'], { cwd: REPO, stdio: 'inherit', env: { ...process.env, TL_COVERAGE: '1' } });
}
const inputs = ['coverage/biome/coverage-final.json', 'coverage/node/coverage-final.json'].map((p) => join(REPO, p));
for (const i of inputs) if (!existsSync(i)) throw new Error(`missing ${i}`);
const summary = writeMergedReport(inputs[0]!, inputs.slice(1), join(REPO, 'coverage'));
const keys = Object.keys(COVERAGE_GATE) as (keyof typeof COVERAGE_GATE)[];
const failed = keys.filter((k) => summary[k].pct < COVERAGE_GATE[k]);
if (failed.length && !process.argv.includes('--no-gate')) {
	console.error(
		`coverage below the upstream baseline: ${failed.map((k) => `${k} ${summary[k].pct}% < ${COVERAGE_GATE[k]}%`).join(', ')}`,
	);
	process.exit(1);
}
