// Real-world validation (§7.8).
// - smoke: run all 29 rules on Testing Library files of real repositories; gate: no rule
//   crashed ("Rule … errored" diagnostics)
// - differential: run upstream eslint-plugin-testing-library on the same files and diff
//   (rule, file, line, column); mismatches are written to the report for triage (not gated)
//
// Repositories come from `eslint-remote-tester-repositories` (as upstream's remote tester).
// Usage: node tools/real-world/run.ts [--repos=40] [--offset=0] [--no-eslint] [--no-gate]
// Needs `pnpm build` and the upstream checkout (UPSTREAM_DIR, default ../eslint-plugin-testing-library).
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';
import { REPO } from '../../tests/harness/harness.ts';

const arg = (name: string, fallback: number) =>
	Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback);
const REPOS = arg('repos', 40);
const OFFSET = arg('offset', 0);
const UPSTREAM = resolve(process.env.UPSTREAM_DIR ?? join(REPO, '../eslint-plugin-testing-library'));
const BIOME = join(REPO, 'node_modules/.bin/biome');
const WORK = join(REPO, 'tests/.tmp/real-world');
const CLONES = join(WORK, 'repos');
const WORKSPACE = join(WORK, 'workspace');
const TEST_ID_PATTERN = '^{fileName}(__([A-Z]+[a-z]_?)+)_$';
const EXTENSIONS = /\.(?:[cm]?[jt]sx?)$/;

const upstreamRequire = createRequire(join(UPSTREAM, 'package.json'));
const { getRepositories, getPathIgnorePattern } = upstreamRequire('eslint-remote-tester-repositories') as {
	getRepositories(): string[];
	getPathIgnorePattern(): string;
};
const ignore = new RegExp(getPathIgnorePattern());

interface Finding {
	file: string;
	rule: string;
	line: number;
	column: number;
}
const key = (f: Finding) => `${f.rule}\u0000${f.file}\u0000${f.line}:${f.column}`;

function clone(repo: string): string | undefined {
	const dir = join(CLONES, repo.replace('/', '__'));
	if (existsSync(join(dir, '.git'))) return dir;
	rmSync(dir, { recursive: true, force: true });
	const r = spawnSync('git', ['clone', '--depth=1', '--quiet', `https://github.com/${repo}.git`, dir], {
		stdio: 'pipe',
		timeout: 300_000,
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
	});
	if (r.status !== 0) {
		console.warn(`skip ${repo}: clone failed`);
		rmSync(dir, { recursive: true, force: true });
		return undefined;
	}
	return dir;
}

function* walk(dir: string): Generator<string> {
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) {
			if (e.name === '.git' || e.name === 'node_modules') continue;
			yield* walk(p);
		} else if (e.isFile() && EXTENSIONS.test(e.name)) yield p;
	}
}

/** Files of a clone that reference Testing Library (both linters see exactly these). */
function testingLibraryFiles(dir: string): string[] {
	const out: string[] = [];
	for (const f of walk(dir)) {
		const rel = `/${relative(CLONES, f)}`;
		if (ignore.test(rel) || statSync(f).size > 512 * 1024) continue;
		if (readFileSync(f, 'utf8').includes('@testing-library/')) out.push(relative(CLONES, f));
	}
	return out;
}

// ── collect ────────────────────────────────────────────────────────────────
mkdirSync(CLONES, { recursive: true });
const repos = getRepositories().slice(OFFSET, OFFSET + REPOS);
const files: string[] = [];
const perRepo: Record<string, number> = {};
for (const repo of repos) {
	const dir = clone(repo);
	if (!dir) continue;
	const found = testingLibraryFiles(dir);
	perRepo[repo] = found.length;
	files.push(...found);
}
rmSync(WORKSPACE, { recursive: true, force: true });
mkdirSync(WORKSPACE, { recursive: true });
for (const f of files) cpSync(join(CLONES, f), join(WORKSPACE, 'files', f));
const rel = files.map((f) => `files/${f}`);
console.error(
	`${files.length} Testing Library files in ${Object.values(perRepo).filter(Boolean).length}/${repos.length} repos`,
);

// ── Biome ──────────────────────────────────────────────────────────────────
const factory = join(REPO, 'dist/factory.js');
if (!existsSync(factory)) throw new Error('run `pnpm build` first');
const rulesSource = execFileSync(
	'node',
	['-e', `process.stdout.write(JSON.stringify(require(${JSON.stringify(join(REPO, 'src/cli/rule-map.json'))})))`],
	{ encoding: 'utf8' },
);
const ruleMap = JSON.parse(rulesSource) as { name: string; biomeName: string }[];
writeFileSync(
	join(WORKSPACE, 'all-rules.biome.js'),
	`import { createRules } from ${JSON.stringify(factory)};
export const { ${ruleMap.map((r) => r.biomeName).join(', ')} } = createRules({
	rules: {
		${ruleMap.map((r) => `'${r.name}': 'error'`).join(',\n\t\t')},
		'consistent-data-testid': ['error', { testIdPattern: ${JSON.stringify(TEST_ID_PATTERN)} }],
	},
});
`,
);
writeFileSync(
	join(WORKSPACE, 'biome.json'),
	JSON.stringify({
		root: true,
		files: { maxSize: 1024 * 1024 },
		linter: { rules: { preset: 'none' } },
		plugins: ['./all-rules.biome.js'],
	}),
);
const t0 = Date.now();
const biomeRun = spawnSync(BIOME, ['lint', 'files', '--reporter=json', '--max-diagnostics=none'], {
	cwd: WORKSPACE,
	encoding: 'utf8',
	maxBuffer: 1 << 30,
});
const biomeMs = Date.now() - t0;
const jsonLine = biomeRun.stdout.split('\n').find((l) => l.startsWith('{'));
if (!jsonLine) throw new Error(`Biome produced no report:\n${biomeRun.stdout}\n${biomeRun.stderr}`);
interface BiomeDiagnostic {
	category: string;
	message: string;
	location?: { path?: string; start?: { line: number; column: number } };
}
const biomeDiagnostics: BiomeDiagnostic[] = JSON.parse(jsonLine).diagnostics;
const errored = biomeDiagnostics.filter((d) => d.category === 'plugin' && /^Rule \S+ errored:/.test(d.message));
const parseErrors = new Set(
	biomeDiagnostics.filter((d) => d.category.startsWith('parse')).map((d) => d.location?.path ?? '?'),
);
/** Biome columns count code points; ESLint's count UTF-16 units. */
const lineCache = new Map<string, string[]>();
const utf16Column = (file: string, line: number, column: number): number => {
	let lines = lineCache.get(file);
	if (!lines) {
		lines = readFileSync(join(WORKSPACE, 'files', file), 'utf8').split('\n');
		lineCache.set(file, lines);
	}
	const text = lines[line - 1] ?? '';
	return (
		Array.from(text)
			.slice(0, column - 1)
			.join('').length + 1
	);
};
const biome: Finding[] = [];
for (const d of biomeDiagnostics) {
	if (d.category !== 'plugin') continue;
	const m = /\(testing-library\/([a-z-]+)\)$/.exec(d.message);
	if (!m || !d.location?.path || !d.location.start) continue;
	const file = d.location.path.replace(/^files\//, '');
	const { line, column } = d.location.start;
	biome.push({ file, rule: m[1]!, line, column: utf16Column(file, line, column) });
}

// ── ESLint (upstream) ──────────────────────────────────────────────────────
let eslint: Finding[] | undefined;
let eslintFatal = new Set<string>();
let eslintMs = 0;
if (!process.argv.includes('--no-eslint')) {
	writeFileSync(join(WORK, 'files.json'), JSON.stringify(rel));
	const t1 = Date.now();
	execFileSync(
		'node',
		[
			join(REPO, 'tools/real-world/eslint-runner.mjs'),
			UPSTREAM,
			WORKSPACE,
			join(WORK, 'files.json'),
			join(WORK, 'eslint.json'),
		],
		{ stdio: 'inherit', maxBuffer: 1 << 30 },
	);
	eslintMs = Date.now() - t1;
	const raw = JSON.parse(readFileSync(join(WORK, 'eslint.json'), 'utf8')) as (Finding & {
		rule: string | null;
		fatal: boolean;
	})[];
	eslintFatal = new Set(raw.filter((m) => m.fatal).map((m) => m.file.replace(/^files\//, '')));
	eslint = raw.filter((m) => m.rule).map((m) => ({ ...m, file: m.file.replace(/^files\//, '') }));
}

// ── report ─────────────────────────────────────────────────────────────────
const lines: string[] = [
	'# Real-world validation',
	'',
	`Repositories ${OFFSET}–${OFFSET + REPOS - 1} of eslint-remote-tester-repositories; ${files.length} Testing Library files in ${Object.values(perRepo).filter(Boolean).length} repos.`,
	'',
	`- Biome: ${biome.length} diagnostics in ${biomeMs} ms; ${parseErrors.size} files Biome can't parse; **${errored.length} rule crashes**`,
];
const report: Record<string, unknown> = { repos: perRepo, files: files.length, biome: biome.length, errored, biomeMs };
if (eslint) {
	// Only compare files both tools could parse.
	const comparable = (f: Finding) => !eslintFatal.has(f.file) && !parseErrors.has(`files/${f.file}`);
	// Multiset comparison: the same rule can report several times at one position.
	const count = (fs: Finding[]) => {
		const m = new Map<string, Finding[]>();
		for (const f of fs.filter(comparable)) m.set(key(f), [...(m.get(key(f)) ?? []), f]);
		return m;
	};
	const b = count(biome);
	const e = count(eslint);
	const onlyBiome: Finding[] = [];
	const onlyEslint: Finding[] = [];
	const matchedByRule = new Map<string, number>();
	let duplicates = 0;
	for (const k of new Set([...b.keys(), ...e.keys()])) {
		const bs = b.get(k) ?? [];
		const es = e.get(k) ?? [];
		const n = Math.min(bs.length, es.length);
		const rule = (bs[0] ?? es[0])!.rule;
		matchedByRule.set(rule, (matchedByRule.get(rule) ?? 0) + n);
		// The same rule reporting twice at one position (upstream: two selectors matching one node)
		// is counted separately from real differences.
		if (n > 0) {
			duplicates += Math.abs(bs.length - es.length);
			continue;
		}
		onlyBiome.push(...bs);
		onlyEslint.push(...es);
	}
	const matched = [...matchedByRule.values()].reduce((x, y) => x + y, 0);
	lines.push(
		`- ESLint (upstream): ${eslint.length} diagnostics in ${eslintMs} ms; ${eslintFatal.size} files ESLint can't parse`,
		`- Differential on files both parse: **${matched} matched**, ${onlyBiome.length} only Biome, ${onlyEslint.length} only ESLint, ${duplicates} repeated reports at a matched position`,
		'',
		'| Rule | Matched | Only Biome | Only ESLint |',
		'| --- | --- | --- | --- |',
	);
	const rules = [...new Set([...biome, ...eslint].map((f) => f.rule))].sort();
	for (const r of rules) {
		const m = matchedByRule.get(r) ?? 0;
		lines.push(
			`| ${r} | ${m} | ${onlyBiome.filter((f) => f.rule === r).length} | ${onlyEslint.filter((f) => f.rule === r).length} |`,
		);
	}
	const sample = (fs: Finding[]) => fs.slice(0, 50).map((f) => `- \`${f.rule}\` ${f.file}:${f.line}:${f.column}`);
	if (onlyBiome.length) lines.push('', '## Only Biome (first 50)', '', ...sample(onlyBiome));
	if (onlyEslint.length) lines.push('', '## Only ESLint (first 50)', '', ...sample(onlyEslint));
	Object.assign(report, { eslint: eslint.length, matched, duplicates, onlyBiome, onlyEslint, eslintMs });
}
if (errored.length) {
	lines.push('', '## Rule crashes', '', ...errored.map((d) => `- ${d.location?.path}: ${d.message.split('\n')[0]}`));
}
writeFileSync(join(WORK, 'report.md'), `${lines.join('\n')}\n`);
writeFileSync(join(WORK, 'report.json'), JSON.stringify(report, null, 2));
console.log(lines.slice(0, 8).join('\n'));
console.log(`\nreport: ${relative(REPO, join(WORK, 'report.md'))}`);
if (errored.length && !process.argv.includes('--no-gate')) process.exitCode = 1;
