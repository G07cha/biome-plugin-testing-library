// BiomeRuleTester harness (§7.3): replays rule cases through the real Biome CLI.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const BIOME = join(REPO, 'node_modules/.bin/biome');

export interface ExpectedError {
	message: string;
	line: number;
	column: number;
	endLine?: number;
	endColumn?: number;
}

export interface HarnessCase {
	id: string;
	kind: 'valid' | 'invalid';
	code: string;
	filename: string;
	options: unknown[];
	settings: Record<string, unknown>;
	errors: ExpectedError[];
	/** Fix-point output, or null when the code is unchanged by fixes. */
	output: string | null;
	/** Only check lint results, not the fix output (when `output` is undefined in custom cases). */
	skipFix?: boolean;
}

export interface ActualDiagnostic {
	message: string;
	severity: string;
	category: string;
	line: number;
	column: number;
	endLine: number;
	endColumn: number;
}

export type CaseStatus = 'pass' | 'fail' | 'invalid-js';

export interface CaseResult {
	case: HarnessCase;
	status: CaseStatus;
	lint: { ok: boolean; actual: ActualDiagnostic[]; problems: string[] };
	fix?: {
		ok: boolean;
		byteExact: boolean;
		actual: string;
		expected: string;
		actualFormatted?: string;
		expectedFormatted?: string;
	};
}

export interface RunOptions {
	/** Upstream rule name used in the plugin config. */
	rule: string;
	biomeName: string;
	keepTmp?: boolean;
	/** Bundle produced beforehand (shared across runs); built on demand otherwise. */
	bundlePath?: string;
	/** Treat these case ids as known invalid JS for Biome (V26). */
	invalidJs?: ReadonlySet<string>;
	/** Coverage mode: the bundle must be built with `{ coverage: true }`; hits are added here. */
	coverage?: CoverageHits;
}

/** Sparse counters per instrumented file, summed across cases. */
export type CoverageHits = Record<
	string,
	{ s: Record<string, number>; f: Record<string, number>; b: Record<string, number[]> }
>;

export function addHits(into: CoverageHits, from: CoverageHits): void {
	for (const [file, fc] of Object.entries(from)) {
		into[file] ??= { s: {}, f: {}, b: {} };
		const t = into[file];
		for (const [k, v] of Object.entries(fc.s)) t.s[k] = (t.s[k] ?? 0) + v;
		for (const [k, v] of Object.entries(fc.f)) t.f[k] = (t.f[k] ?? 0) + v;
		for (const [k, v] of Object.entries(fc.b)) {
			const cur = t.b[k] ?? v.map(() => 0);
			t.b[k] = cur.map((c, i) => c + (v[i] ?? 0));
		}
	}
}

// ---------------------------------------------------------------------------

/** Bundles src/factory.ts into `outDir/factory.mjs` (runtime API external). */
export async function buildBundle(outDir: string, options: { coverage?: boolean } = {}): Promise<string> {
	const { build } = await import('rolldown');
	mkdirSync(outDir, { recursive: true });
	const file = join(outDir, 'factory.mjs');
	await build({
		input: join(REPO, 'src/factory.ts'),
		external: ['@biomejs/runtime/plugin'],
		platform: 'neutral',
		logLevel: 'silent',
		transform: { target: 'es2020' },
		output: { file, format: 'esm', sourcemap: options.coverage ? true : undefined },
	} as never);
	if (options.coverage) {
		const { createInstrumenter } = await import('istanbul-lib-instrument');
		const instrumenter = createInstrumenter({
			esModules: true,
			produceSourceMap: false,
			coverageGlobalScope: 'globalThis',
			coverageGlobalScopeFunc: false,
		});
		const map = JSON.parse(readFileSync(`${file}.map`, 'utf8'));
		const code = instrumenter.instrumentSync(readFileSync(file, 'utf8'), file, map);
		writeFileSync(file, code);
		writeFileSync(join(outDir, 'coverage-map.json'), JSON.stringify(instrumenter.lastFileCoverage()));
	}
	return file;
}

/** Rule appended to each plugin in coverage mode: flushes the bundle's counters on the last visit (no exit hook exists). */
function coverageFlushRule(bundle: string, rule: string): string {
	return `
import { defineRule as __d, ast as __a, nodeKinds as __k, registerDiagnostic as __r } from '@biomejs/runtime/plugin';
import { findRule as __find } from ${JSON.stringify(bundle)};
const __kinds = __find(${JSON.stringify(rule)}).visit;
const __set = __k(...__kinds.filter((k) => k !== 'JS_MODULE' && k !== 'JS_SCRIPT'));
let __total = 0, __seen = 0, __root;
export const zzCoverageFlush = __d({ query: __a('JS_MODULE', 'JS_SCRIPT', ...__kinds), run(node) {
  if (node.kind === 'JS_MODULE' || node.kind === 'JS_SCRIPT') { __root = node; __seen = 0; __total = 1 + node.descendants(__set).length; }
  __seen++;
  if (__seen !== __total) return;
  const cov = globalThis.__coverage__ || {};
  const out = {};
  for (const [file, fc] of Object.entries(cov)) {
    const s = {}, f = {}, b = {};
    for (const [k, v] of Object.entries(fc.s)) if (v) s[k] = v;
    for (const [k, v] of Object.entries(fc.f)) if (v) f[k] = v;
    for (const [k, v] of Object.entries(fc.b)) if (v.some(Boolean)) b[k] = v;
    out[file] = { s, f, b };
  }
  __r(__root, 'information', '__cov__' + JSON.stringify(out));
}});
`;
}

function caseRelPath(c: HarnessCase): string {
	let f = c.filename.replace(/\\/g, '/').replace(/^\/+/, '');
	f = f.replace(/\.(jsx?|tsx?|mjs|cjs|mts|cts)$/, '');
	return `${f}.tsx`;
}

function configKey(c: HarnessCase): string {
	return JSON.stringify([c.options, c.settings]);
}

interface Layout {
	dir: string;
	cfgOf: Map<string, number>;
	pathOf: Map<string, string>; // case id → path relative to cases root
}

function writePlugins(dir: string, bundle: string, cases: HarnessCase[], opts: RunOptions): Map<string, number> {
	const cfgOf = new Map<string, number>();
	const configs: HarnessCase[] = [];
	for (const c of cases) {
		const key = configKey(c);
		if (!cfgOf.has(key)) {
			cfgOf.set(key, configs.length);
			configs.push(c);
		}
	}
	mkdirSync(join(dir, 'plugins'), { recursive: true });
	configs.forEach((c, i) => {
		const cfg = {
			settings: c.settings,
			rules: { [opts.rule]: ['error', ...c.options] },
		};
		writeFileSync(
			join(dir, 'plugins', `cfg${i}.mjs`),
			`import { createRules } from ${JSON.stringify(bundle)};\nexport const { ${opts.biomeName} } = createRules(${JSON.stringify(cfg).replaceAll('{"$undefined":true}', 'undefined')});\n${
				opts.coverage ? coverageFlushRule(bundle, opts.rule) : ''
			}`,
		);
	});
	const overrides = configs.map((_, i) => ({ includes: [`**/cfg${i}/**`], plugins: [`./plugins/cfg${i}.mjs`] }));
	writeFileSync(
		join(dir, 'biome.json'),
		JSON.stringify({
			root: true,
			vcs: { enabled: false },
			files: { ignoreUnknown: true, maxSize: 10485760 },
			linter: { enabled: true, rules: { preset: 'none' } },
			formatter: { enabled: false },
			assist: { enabled: false },
			javascript: { parser: { unsafeParameterDecoratorsEnabled: true } },
			overrides,
		}),
	);
	mkdirSync(join(dir, 'format'), { recursive: true });
	writeFileSync(
		join(dir, 'format', 'biome.json'),
		JSON.stringify({
			root: true,
			vcs: { enabled: false },
			files: { ignoreUnknown: true, maxSize: 10485760 },
			linter: { enabled: false },
			formatter: { enabled: true, indentStyle: 'space', indentWidth: 2, lineWidth: 80 },
			javascript: { formatter: { quoteStyle: 'single', semicolons: 'always', trailingCommas: 'all' } },
			assist: { enabled: false },
		}),
	);
	return cfgOf;
}

function layout(
	dir: string,
	sub: string,
	cases: HarnessCase[],
	cfgOf: Map<string, number>,
	contents: (c: HarnessCase) => string,
): Layout {
	const pathOf = new Map<string, string>();
	cases.forEach((c, i) => {
		const rel = `cfg${cfgOf.get(configKey(c))}/c${i}/${caseRelPath(c)}`;
		const full = join(dir, sub, rel);
		mkdirSync(dirname(full), { recursive: true });
		writeFileSync(full, contents(c));
		pathOf.set(c.id, `${sub}/${rel}`);
	});
	return { dir, cfgOf, pathOf };
}

interface RawDiagnostic {
	severity: string;
	message: string;
	category: string;
	location?: { path?: string; start?: { line: number; column: number }; end?: { line: number; column: number } };
}

async function biome(args: string[], cwd: string): Promise<{ stdout: string; stderr: string }> {
	try {
		return await exec(BIOME, args, { cwd, maxBuffer: 1 << 30 });
	} catch (e) {
		const err = e as { stdout?: string; stderr?: string };
		return { stdout: err.stdout ?? '', stderr: err.stderr ?? '' };
	}
}

async function lintJson(cwd: string, target: string): Promise<RawDiagnostic[]> {
	const { stdout, stderr } = await biome(
		['lint', '--reporter=json', '--max-diagnostics=none', '--colors=off', target],
		cwd,
	);
	const line = stdout.split('\n').find((l) => l.startsWith('{"summary"'));
	if (!line) throw new Error(`biome produced no JSON report:\n${stdout}\n${stderr}`);
	return JSON.parse(line).diagnostics as RawDiagnostic[];
}

function compareErrors(expected: ExpectedError[], actual: ActualDiagnostic[]): string[] {
	const problems: string[] = [];
	const sortKey = (e: { line: number; column: number; endLine?: number; endColumn?: number; message: string }) => [
		e.line,
		e.column,
		e.endLine ?? 0,
		e.endColumn ?? 0,
	];
	const cmp = (a: number[], b: number[]) => {
		for (let i = 0; i < a.length; i++)
			if ((a[i] as number) !== (b[i] as number)) return (a[i] as number) - (b[i] as number);
		return 0;
	};
	const exp = [...expected].sort((a, b) => cmp(sortKey(a), sortKey(b)) || a.message.localeCompare(b.message));
	const act = [...actual].sort((a, b) => cmp(sortKey(a), sortKey(b)) || a.message.localeCompare(b.message));
	if (exp.length !== act.length) problems.push(`expected ${exp.length} diagnostic(s), got ${act.length}`);
	const n = Math.min(exp.length, act.length);
	for (let i = 0; i < n; i++) {
		const e = exp[i] as ExpectedError;
		const a = act[i] as ActualDiagnostic;
		if (e.message !== a.message)
			problems.push(`[${i}] message: expected ${JSON.stringify(e.message)}, got ${JSON.stringify(a.message)}`);
		const pos = (x: { line: number; column: number; endLine?: number; endColumn?: number }) =>
			`${x.line}:${x.column}${x.endLine !== undefined ? `-${x.endLine}:${x.endColumn}` : ''}`;
		const ePos = pos(e);
		const aPos = pos({
			line: a.line,
			column: a.column,
			...(e.endLine !== undefined ? { endLine: a.endLine, endColumn: a.endColumn } : {}),
		});
		if (ePos !== aPos) problems.push(`[${i}] position: expected ${ePos}, got ${aPos}`);
	}
	return problems;
}

/** Runs lint + fix passes for a batch of cases of one rule. */
export async function runCases(cases: HarnessCase[], options: RunOptions): Promise<CaseResult[]> {
	// Suite-wide coverage (TL_COVERAGE_DIR, set by global-setup): hits go to one file per run.
	const suiteCoverageDir = options.coverage ? undefined : process.env.TL_COVERAGE_DIR;
	const opts: RunOptions = suiteCoverageDir ? { ...options, coverage: {} } : options;
	const root = join(tmpdir(), 'tl-harness');
	mkdirSync(root, { recursive: true });
	const dir = mkdtempSync(join(root, `${opts.rule}-`));
	try {
		const bundle = opts.bundlePath ?? (await buildBundle(join(dir, 'bundle')));
		const cfgOf = writePlugins(dir, bundle, cases, opts);

		// lint pass
		const lint = layout(dir, 'lint', cases, cfgOf, (c) => c.code);
		const diags = await lintJson(dir, 'lint');
		const byPath = new Map<string, RawDiagnostic[]>();
		const global: RawDiagnostic[] = [];
		for (const d of diags) {
			if (d.message.startsWith('__cov__')) {
				if (opts.coverage) addHits(opts.coverage, JSON.parse(d.message.slice(7)));
				continue;
			}
			const p = d.location?.path?.replace(/\\/g, '/');
			if (!p) {
				global.push(d);
				continue;
			}
			const list = byPath.get(p) ?? [];
			list.push(d);
			byPath.set(p, list);
		}
		const pluginErrors = global.filter((d) => d.category !== 'deserialize' || d.severity === 'error');
		if (pluginErrors.length) {
			throw new Error(
				`Biome reported configuration/plugin errors:\n${pluginErrors.map((d) => `${d.category}: ${d.message}`).join('\n')}`,
			);
		}

		const results: CaseResult[] = cases.map((c) => {
			const rel = lint.pathOf.get(c.id) as string;
			const own = byPath.get(rel) ?? [];
			const parse = own.filter((d) => d.category.startsWith('parse'));
			const errored = own.filter(
				(d) => d.category === 'plugin' && /errored/i.test(d.message) && d.severity !== 'error',
			);
			const actual: ActualDiagnostic[] = own
				.filter((d) => d.category === 'plugin' && !errored.includes(d))
				.map((d) => ({
					message: d.message.replace(/ \(testing-library\/[a-z-]+\)$/, ''),
					severity: d.severity,
					category: d.category,
					line: d.location?.start?.line ?? 0,
					column: d.location?.start?.column ?? 0,
					endLine: d.location?.end?.line ?? 0,
					endColumn: d.location?.end?.column ?? 0,
				}));
			const problems: string[] = [];
			for (const d of errored) problems.push(`rule errored: ${d.message}`);
			const other = own.filter((d) => d.category !== 'plugin' && !d.category.startsWith('parse'));
			for (const d of other) problems.push(`unexpected diagnostic ${d.category}: ${d.message}`);
			if (parse.length) {
				const listed = opts.invalidJs?.has(c.id);
				return {
					case: c,
					status: listed ? 'invalid-js' : 'fail',
					lint: { ok: false, actual, problems: [`parse error: ${parse[0]?.message}`, ...problems] },
				};
			}
			problems.push(...compareErrors(c.errors, actual));
			return {
				case: c,
				status: problems.length ? 'fail' : 'pass',
				lint: { ok: problems.length === 0, actual, problems },
			};
		});

		// fix pass
		const fixCases = results
			.filter((r) => r.status !== 'invalid-js' && r.case.kind === 'invalid' && !r.case.skipFix)
			.map((r) => r.case);
		if (fixCases.length) {
			const fixLayout = layout(dir, 'fix', fixCases, cfgOf, (c) => c.code);
			const expLayout = layout(dir, 'expected', fixCases, cfgOf, (c) => c.output ?? c.code);
			await biome(['lint', '--write', '--unsafe', '--max-diagnostics=0', '--colors=off', 'fix'], dir);
			const raw = new Map(
				fixCases.map((c) => [c.id, readFileSync(join(dir, fixLayout.pathOf.get(c.id) as string), 'utf8')]),
			);
			await biome(
				['format', '--write', '--config-path=format', '--max-diagnostics=0', '--colors=off', 'fix', 'expected'],
				dir,
			);
			for (const c of fixCases) {
				const r = results.find((x) => x.case.id === c.id) as CaseResult;
				const actual = raw.get(c.id) as string;
				const expected = c.output ?? c.code;
				const actualFormatted = readFileSync(join(dir, fixLayout.pathOf.get(c.id) as string), 'utf8');
				const expectedFormatted = readFileSync(join(dir, expLayout.pathOf.get(c.id) as string), 'utf8');
				const ok = actualFormatted === expectedFormatted;
				r.fix = { ok, byteExact: actual === expected, actual, expected, actualFormatted, expectedFormatted };
				if (!ok) r.status = 'fail';
			}
		}
		if (suiteCoverageDir && opts.coverage) {
			mkdirSync(suiteCoverageDir, { recursive: true });
			writeFileSync(join(suiteCoverageDir, `${basename(dir)}.json`), JSON.stringify(opts.coverage));
		}
		return results;
	} finally {
		if (!opts.keepTmp) rmSync(dir, { recursive: true, force: true });
		else console.error(`harness tmp dir kept: ${dir}`);
	}
}

// ---------------------------------------------------------------------------
// Upstream fixtures and deviations
// ---------------------------------------------------------------------------

export interface UpstreamCase {
	id: string;
	kind: 'valid' | 'invalid';
	code: string;
	filename: string;
	options: unknown[];
	settings: Record<string, unknown>;
	golden: {
		errors: { message: string; line: number; column: number; endLine?: number; endColumn?: number; fatal: boolean }[];
		output: string | null;
	};
}

export function loadUpstreamCases(rule: string): HarnessCase[] {
	const file = join(REPO, 'tests/fixtures/upstream', `${rule}.json`);
	const { cases } = JSON.parse(readFileSync(file, 'utf8')) as { cases: UpstreamCase[] };
	return cases.map((c) => ({
		id: c.id,
		kind: c.kind,
		code: c.code,
		filename: c.filename,
		options: c.options,
		settings: c.settings,
		errors: c.golden.errors
			.filter((e) => !e.fatal)
			.map((e) => ({ message: e.message, line: e.line, column: e.column, endLine: e.endLine, endColumn: e.endColumn })),
		output: c.golden.output,
	}));
}

export interface Deviation {
	rule: string;
	caseId: string;
	category: 'invalid-js' | 'improvement' | 'location' | 'fix-shape' | 'upstream-bug';
	reason: string;
	testRef?: string;
	approvedBy?: string;
}

export function loadDeviations(rule?: string): Deviation[] {
	const dir = join(REPO, 'tests/fixtures/deviations');
	if (!existsSync(dir)) return [];
	const all = readdirSync(dir)
		.filter((f) => f.endsWith('.json'))
		.flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Deviation[]);
	return rule ? all.filter((d) => d.rule === rule) : all;
}

export function loadInvalidJs(rule?: string): Set<string> {
	const file = join(REPO, 'tests/fixtures/invalid-js.json');
	if (!existsSync(file)) return new Set();
	const ids = JSON.parse(readFileSync(file, 'utf8')) as string[];
	return new Set(rule ? ids.filter((id) => id.startsWith(`${rule}/`)) : ids);
}

export interface RuleReport {
	rule: string;
	total: number;
	pass: number;
	fail: number;
	invalidJs: number;
	deviations: number;
	stale: string[];
	unexpected: CaseResult[];
	fixTotal: number;
	fixPass: number;
	fixByteExact: number;
	results: CaseResult[];
}

export function summarize(rule: string, results: CaseResult[], deviations: Deviation[]): RuleReport {
	const devIds = new Map(deviations.filter((d) => d.category !== 'invalid-js').map((d) => [d.caseId, d]));
	const unexpected = results.filter((r) => r.status === 'fail' && !devIds.has(r.case.id));
	const stale = results.filter((r) => r.status === 'pass' && devIds.has(r.case.id)).map((r) => r.case.id);
	const fixed = results.filter((r) => r.fix);
	return {
		rule,
		total: results.length,
		pass: results.filter((r) => r.status === 'pass').length,
		fail: results.filter((r) => r.status === 'fail').length,
		invalidJs: results.filter((r) => r.status === 'invalid-js').length,
		deviations: results.filter((r) => r.status === 'fail' && devIds.has(r.case.id)).length,
		stale,
		unexpected,
		fixTotal: fixed.length,
		fixPass: fixed.filter((r) => r.fix?.ok).length,
		fixByteExact: fixed.filter((r) => r.fix?.byteExact).length,
		results,
	};
}

export function formatFailure(r: CaseResult): string {
	const lines = [
		`✗ ${r.case.id}  (${r.case.filename}${r.case.options.length ? ` options=${JSON.stringify(r.case.options)}` : ''}${Object.keys(r.case.settings).length ? ` settings=${JSON.stringify(r.case.settings)}` : ''})`,
	];
	lines.push('  code:', ...r.case.code.split('\n').map((l, i) => `   ${String(i + 1).padStart(3)}| ${l}`));
	if (!r.lint.ok) {
		lines.push('  lint problems:', ...r.lint.problems.map((p) => `    - ${p}`));
		lines.push(
			'  expected:',
			...r.case.errors.map((e) => `    ${e.line}:${e.column}-${e.endLine}:${e.endColumn} ${e.message}`),
		);
		lines.push(
			'  actual:',
			...r.lint.actual.map((a) => `    ${a.line}:${a.column}-${a.endLine}:${a.endColumn} ${a.message}`),
		);
	}
	if (r.fix && !r.fix.ok) {
		lines.push('  fix mismatch (formatted):');
		lines.push('   expected:', ...(r.fix.expectedFormatted ?? '').split('\n').map((l) => `    | ${l}`));
		lines.push('   actual:', ...(r.fix.actualFormatted ?? '').split('\n').map((l) => `    | ${l}`));
	}
	return lines.join('\n');
}
