// Builds the plugin bundle once per vitest run (§7.3 step 4); tests read TL_BUNDLE.
// With TL_COVERAGE=1 the bundle is instrumented, every harness run records its hits under
// TL_COVERAGE_DIR, and teardown writes them to coverage/biome (merged by tools/coverage.ts).
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { writeBiomeCoverage } from './coverage.ts';
import { addHits, buildBundle, type CoverageHits, REPO } from './harness.ts';

export default async function setup() {
	const coverage = process.env.TL_COVERAGE === '1';
	const dir = join(REPO, coverage ? 'tests/.tmp/bundle-coverage' : 'tests/.tmp/bundle');
	mkdirSync(dir, { recursive: true });
	process.env.TL_BUNDLE = await buildBundle(dir, { coverage });
	if (!coverage) return;
	const hitsDir = join(dir, 'hits');
	rmSync(hitsDir, { recursive: true, force: true });
	process.env.TL_COVERAGE_DIR = hitsDir;
	return async () => {
		const hits: CoverageHits = {};
		for (const f of readdirSync(hitsDir)) addHits(hits, JSON.parse(readFileSync(join(hitsDir, f), 'utf8')));
		await writeBiomeCoverage(dir, hits, join(REPO, 'coverage/biome'));
	};
}
