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
type Loc = { start: { line: number; column: number }; end: { line: number; column: number } };
const locKey = (l: Loc) => `${l.start.line}:${l.start.column}-${l.end.line}:${l.end.column}`;
const startKey = (l: Loc) => `${l.start.line}:${l.start.column}`;

/**
 * Finds `extra`'s value for a `base` location: the exact location, else the same start position
 * when it is unique on both sides (the bundle's source map can end a multi-line statement on
 * another line than the TypeScript source does).
 */
function locator<T>(base: Loc[], extra: [Loc, T][]): (l: Loc) => T | undefined {
	const exact = new Map(extra.map(([l, v]) => [locKey(l), v]));
	const count = (locs: Loc[]) => {
		const n = new Map<string, number>();
		for (const l of locs) n.set(startKey(l), (n.get(startKey(l)) ?? 0) + 1);
		return n;
	};
	const baseStarts = count(base);
	const extraStarts = count(extra.map(([l]) => l));
	const byStart = new Map(extra.map(([l, v]) => [startKey(l), v]));
	return (l) => {
		const hit = exact.get(locKey(l));
		if (hit !== undefined) return hit;
		const s = startKey(l);
		return baseStarts.get(s) === 1 && extraStarts.get(s) === 1 ? byStart.get(s) : undefined;
	};
}

/**
 * Adds `extra`'s hits to `base` by source location: both come from different instrumentations
 * (source-mapped bundle vs. direct TS), so counter ids don't line up. Unmatched items are ignored.
 */
function mergeByLocation(base: FileData, extra: FileData): void {
	const stmt = locator(
		Object.values(base.statementMap),
		Object.entries(extra.statementMap).map(([k, l]) => [l, extra.s[k] ?? 0]),
	);
	for (const [k, l] of Object.entries(base.statementMap)) base.s[k] = (base.s[k] ?? 0) + (stmt(l) ?? 0);
	const fn = locator(
		Object.values(base.fnMap).map((f) => f.loc),
		Object.entries(extra.fnMap).map(([k, f]) => [f.loc, extra.f[k] ?? 0]),
	);
	for (const [k, f] of Object.entries(base.fnMap)) base.f[k] = (base.f[k] ?? 0) + (fn(f.loc) ?? 0);
	const branch = locator(
		Object.values(base.branchMap).map((b) => b.loc),
		Object.entries(extra.branchMap).map(([k, b]) => [b.loc, extra.b[k] ?? []]),
	);
	for (const [k, b] of Object.entries(base.branchMap)) {
		const other = branch(b.loc);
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
