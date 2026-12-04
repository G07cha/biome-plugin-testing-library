// Coverage measured inside Biome (§7.6): instrumented bundle, all upstream fixtures of
// implemented rules (+ fake-rule), merged into coverage/ (lcov, text-summary, json-summary).
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeCoverageReport } from '../tests/harness/coverage.ts';
import {
	buildBundle,
	type CoverageHits,
	loadInvalidJs,
	loadUpstreamCases,
	REPO,
	runCases,
} from '../tests/harness/harness.ts';

const implemented = readdirSync(join(REPO, 'src/rules'))
	.filter((f) => f.endsWith('.ts') && f !== 'index.ts')
	.map((f) => /name: '([a-z-]+)'/.exec(readFileSync(join(REPO, 'src/rules', f), 'utf8'))?.[1])
	.filter((n): n is string => !!n);
const toCamel = (s: string) => s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

const bundleDir = mkdtempSync(join(tmpdir(), 'tl-coverage-'));
const bundlePath = await buildBundle(bundleDir, { coverage: true });
const hits: CoverageHits = {};
for (const rule of implemented) {
	const cases = loadUpstreamCases(rule);
	await runCases(cases, { rule, biomeName: toCamel(rule), bundlePath, invalidJs: loadInvalidJs(rule), coverage: hits });
	console.error(`covered ${rule} (${cases.length} cases)`);
}
const summary = await writeCoverageReport(bundleDir, hits, join(REPO, 'coverage'));
const pct = (k: 'statements' | 'branches' | 'functions' | 'lines') => summary[k].pct;
const thresholds = { statements: 90, branches: 90, functions: 90, lines: 90 };
const failed = (Object.keys(thresholds) as (keyof typeof thresholds)[]).filter((k) => pct(k) < thresholds[k]);
if (failed.length && !process.argv.includes('--no-gate')) {
	console.error(`coverage below threshold: ${failed.map((k) => `${k} ${pct(k)}%`).join(', ')}`);
	process.exit(1);
}
