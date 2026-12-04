// Coverage (§7.6): counters collected inside Biome (instrumented bundle) are remapped to src/
// through the bundle's source map, then merged with Node-side unit-test coverage.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import libCoverage from 'istanbul-lib-coverage';
import libReport from 'istanbul-lib-report';
import libSourceMaps from 'istanbul-lib-source-maps';
import reports from 'istanbul-reports';
import type { CoverageHits } from './harness.ts';

/** Upstream eslint-plugin-testing-library coverage at the baseline commit (Phase 7 gate). */
export const COVERAGE_GATE = { statements: 96.8, branches: 92.3, functions: 99.3, lines: 96.8 } as const;

/** Writes `coverage-final.json` (src paths) for the hits collected inside Biome. */
export async function writeBiomeCoverage(bundleDir: string, hits: CoverageHits, outDir: string): Promise<void> {
	const fileCoverage = JSON.parse(readFileSync(join(bundleDir, 'coverage-map.json'), 'utf8'));
	const h = hits[fileCoverage.path];
	if (h) {
		for (const [k, v] of Object.entries(h.s)) fileCoverage.s[k] = v;
		for (const [k, v] of Object.entries(h.f)) fileCoverage.f[k] = v;
		for (const [k, v] of Object.entries(h.b)) fileCoverage.b[k] = v;
	}
	const map = libCoverage.createCoverageMap({ [fileCoverage.path]: fileCoverage });
	const remapped = await libSourceMaps.createSourceMapStore().transformCoverage(map);
	const filtered = libCoverage.createCoverageMap({});
	for (const f of remapped.files()) if (f.includes('/src/')) filtered.addFileCoverage(remapped.fileCoverageFor(f));
	mkdirSync(outDir, { recursive: true });
	writeFileSync(join(outDir, 'coverage-final.json'), JSON.stringify(filtered.toJSON()));
}

type FileData = libCoverage.FileCoverageData;
const locKey = (l: { start: { line: number; column: number }; end: { line: number; column: number } }) =>
	`${l.start.line}:${l.start.column}-${l.end.line}:${l.end.column}`;

/**
 * Adds `extra`'s hits to `base` by source location: both come from different instrumentations
 * (source-mapped bundle vs. direct TS), so counter ids don't line up. Unmatched items are ignored.
 */
function mergeByLocation(base: FileData, extra: FileData): void {
	const stmts = new Map(Object.entries(extra.statementMap).map(([k, l]) => [locKey(l), extra.s[k] ?? 0]));
	for (const [k, l] of Object.entries(base.statementMap)) base.s[k] = (base.s[k] ?? 0) + (stmts.get(locKey(l)) ?? 0);
	const fns = new Map(Object.entries(extra.fnMap).map(([k, f]) => [locKey(f.loc), extra.f[k] ?? 0]));
	for (const [k, f] of Object.entries(base.fnMap)) base.f[k] = (base.f[k] ?? 0) + (fns.get(locKey(f.loc)) ?? 0);
	const branches = new Map(Object.entries(extra.branchMap).map(([k, b]) => [locKey(b.loc), extra.b[k] ?? []]));
	for (const [k, b] of Object.entries(base.branchMap)) {
		const other = branches.get(locKey(b.loc));
		if (other && other.length === base.b[k]?.length) base.b[k] = base.b[k]!.map((v, i) => v + (other[i] ?? 0));
	}
}

/**
 * Merges the in-Biome report (`primary`) with Node-side reports into `outDir`. Files only the
 * Node side saw are added as is; returns the summary.
 */
export function writeMergedReport(primary: string, others: string[], outDir: string): libCoverage.CoverageSummaryData {
	const base: Record<string, FileData> = JSON.parse(readFileSync(primary, 'utf8'));
	for (const input of others) {
		const extra: Record<string, FileData> = JSON.parse(readFileSync(input, 'utf8'));
		for (const [file, data] of Object.entries(extra)) {
			if (base[file]) mergeByLocation(base[file], data);
			else base[file] = data;
		}
	}
	const map = libCoverage.createCoverageMap(base);
	const context = libReport.createContext({ dir: outDir, coverageMap: map });
	for (const r of ['text-summary', 'lcovonly', 'json-summary', 'json'] as const) reports.create(r).execute(context);
	reports.create('text', { file: 'coverage.txt' }).execute(context);
	return map.getCoverageSummary().data;
}
