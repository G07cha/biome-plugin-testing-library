// Merges coverage counters collected inside Biome into an istanbul report (§7.6).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import libCoverage from 'istanbul-lib-coverage';
import libReport from 'istanbul-lib-report';
import libSourceMaps from 'istanbul-lib-source-maps';
import reports from 'istanbul-reports';
import type { CoverageHits } from './harness.ts';

export async function writeCoverageReport(
	bundleDir: string,
	hits: CoverageHits,
	outDir: string,
): Promise<libCoverage.CoverageSummaryData> {
	const fileCoverage = JSON.parse(readFileSync(join(bundleDir, 'coverage-map.json'), 'utf8'));
	const h = hits[fileCoverage.path];
	if (h) {
		for (const [k, v] of Object.entries(h.s)) fileCoverage.s[k] = v;
		for (const [k, v] of Object.entries(h.f)) fileCoverage.f[k] = v;
		for (const [k, v] of Object.entries(h.b)) fileCoverage.b[k] = v;
	}
	const map = libCoverage.createCoverageMap({ [fileCoverage.path]: fileCoverage });
	const store = libSourceMaps.createSourceMapStore();
	const remapped = await store.transformCoverage(map);
	const filtered = libCoverage.createCoverageMap({});
	for (const f of remapped.files()) if (f.includes('/src/')) filtered.addFileCoverage(remapped.fileCoverageFor(f));
	const context = libReport.createContext({ dir: outDir, coverageMap: filtered });
	for (const r of ['text-summary', 'lcovonly', 'json-summary'] as const) reports.create(r).execute(context);
	return filtered.getCoverageSummary().data;
}
