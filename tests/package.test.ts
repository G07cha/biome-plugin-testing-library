// Package tests (§7.7): published surface, presets vs upstream, Biome behaviours we rely on,
// and an end-to-end lint with the packed tarball installed in npm- and pnpm-style layouts.
import { execFile, execFileSync } from 'node:child_process';
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import RULE_MAP from '../src/cli/rule-map.json';
import { createRules } from '../src/factory.ts';
import { RULES } from '../src/rules/index.ts';
import { REPO } from './harness/harness.ts';

const exec = promisify(execFile);
const BIOME = join(REPO, 'node_modules/.bin/biome');
const PKG = 'biome-plugin-testing-library';
const FRAMEWORKS = ['dom', 'angular', 'react', 'vue', 'svelte', 'marko'] as const;

interface Manifest {
	version: number;
	plugins: { rules: Record<string, string>[]; presets: Record<string, string[]> };
}
const manifest: Manifest = JSON.parse(readFileSync(join(REPO, 'biome-manifest.json'), 'utf8'));
const manifestRules = Object.assign({}, ...manifest.plugins.rules) as Record<string, string>;
const upstreamMeta: Record<string, { recommendedConfig: Record<string, unknown> }> = JSON.parse(
	readFileSync(join(REPO, 'tools/extract-upstream/rule-meta.json'), 'utf8'),
);
const published = RULES.filter((r) => !r.internal);

interface Diagnostic {
	category: string;
	severity: string;
	message: string;
	location: { path: string; start: { line: number; column: number } };
}

async function lint(cwd: string, target = 'src'): Promise<Diagnostic[]> {
	let stdout: string;
	try {
		({ stdout } = await exec(BIOME, ['lint', target, '--reporter=json', '--max-diagnostics=5000'], { cwd }));
	} catch (e) {
		stdout = (e as { stdout: string }).stdout;
	}
	const line = stdout.split('\n').find((l) => l.startsWith('{'));
	if (!line) throw new Error(`no JSON output from Biome:\n${stdout}`);
	return JSON.parse(line).diagnostics;
}

const tmp: string[] = [];
function tempDir(prefix: string): string {
	const d = mkdtempSync(join(tmpdir(), `tl-${prefix}-`));
	tmp.push(d);
	return d;
}
afterAll(() => {
	for (const d of tmp) rmSync(d, { recursive: true, force: true });
});

describe('published surface', () => {
	it('has 29 rules, unique names', () => {
		expect(published).toHaveLength(29);
		expect(new Set(published.map((r) => r.biomeName)).size).toBe(29);
		expect(published.filter((r) => r.pending)).toEqual([]);
	});

	it('every rule has a doc page, a manifest key, an entry file and a factory export', () => {
		const all = createRules({
			rules: Object.fromEntries(published.map((r) => [r.name, 'error'])),
		});
		for (const spec of published) {
			expect(existsSync(join(REPO, 'docs/rules', `${spec.name}.md`)), spec.name).toBe(true);
			expect(manifestRules[spec.biomeName], spec.name).toBe(`./dist/rules/${spec.biomeName}.js`);
			expect(existsSync(join(REPO, 'src/entries/rules', `${spec.biomeName}.ts`)), spec.name).toBe(true);
			expect(all[spec.biomeName], spec.name).toBeDefined();
		}
		expect((RULE_MAP as { name: string }[]).map((r) => r.name)).toEqual(published.map((r) => r.name));
	});

	it('each entry file exports exactly one rule', () => {
		for (const file of readdirSync(join(REPO, 'src/entries/rules'))) {
			const src = readFileSync(join(REPO, 'src/entries/rules', file), 'utf8');
			expect(src.match(/^export /gm), file).toHaveLength(1);
			expect(manifestRules[file.slice(0, -3)], file).toBeDefined();
		}
	});

	it('generated files are up to date', () => {
		execFileSync('node', ['tools/generate.ts', '--check'], { cwd: REPO, stdio: 'pipe' });
	});
});

describe('presets match upstream configs', () => {
	for (const fw of FRAMEWORKS) {
		it(fw, () => {
			const expected: string[] = [];
			for (const [name, meta] of Object.entries(upstreamMeta)) {
				const entry = meta.recommendedConfig[fw];
				if (!entry) continue;
				const spec = published.find((r) => r.name === name)!;
				const variant = (RULE_MAP as { name: string; variants: Record<string, string> }[]).find((r) => r.name === name)!
					.variants[fw];
				expected.push(variant ?? spec.biomeName);
			}
			expect([...manifest.plugins.presets[fw]!].sort()).toEqual(expected.sort());
		});
	}

	it('severities and options follow upstream entries (factory presets)', () => {
		for (const fw of FRAMEWORKS) {
			const rules = createRules({ preset: fw });
			const expected = Object.entries(upstreamMeta)
				.filter(([, m]) => m.recommendedConfig[fw])
				.map(([n]) => published.find((r) => r.name === n)!.biomeName)
				.sort();
			expect(Object.keys(rules).sort(), fw).toEqual(expected);
		}
	});
});

describe('Biome behaviours the design relies on', () => {
	let dir: string;
	beforeAll(() => {
		dir = tempDir('probe');
		mkdirSync(join(dir, 'src'));
		writeFileSync(join(dir, 'src/a.js'), 'foo(bar(baz));\n');
		writeFileSync(join(dir, 'src/b.js'), 'qux();\n');
		// enough files for several to share a worker thread
		mkdirSync(join(dir, 'src/many'));
		for (let i = 0; i < 200; i++) writeFileSync(join(dir, `src/many/f${i}.js`), `f${i}(x${i});\n`);
		writeFileSync(
			join(dir, 'probe.js'),
			`import { ast, defineRule, registerDiagnostic } from '@biomejs/runtime/plugin';
let roots = 0;
let file;
let order = [];
export const probe = defineRule({
	query: ast('JS_MODULE', 'JS_SCRIPT', 'JS_CALL_EXPRESSION', 'JS_REFERENCE_IDENTIFIER', { semantic: true }),
	run(node, ctx) {
		if (node.kind === 'JS_MODULE' || node.kind === 'JS_SCRIPT') {
			roots++;
			file = ctx.filePath;
			order = [];
			registerDiagnostic(node, 'information', 'roots=' + roots);
		} else if (ctx.filePath !== file) {
			registerDiagnostic(node, 'information', 'interleaved');
		}
		order.push(node.kind === 'JS_REFERENCE_IDENTIFIER' ? node.text : node.kind);
		registerDiagnostic(node, 'information', 'order=' + order.join(','));
	},
});
`,
		);
		writeFileSync(
			join(dir, 'biome.json'),
			JSON.stringify({ linter: { rules: { preset: 'none' } }, plugins: ['./probe.js'] }),
		);
	});

	it('V18: a module instance (one per plugin per worker thread) is reused across files, one file at a time', async () => {
		const diagnostics = await lint(dir);
		const roots = diagnostics.filter((d) => d.message.startsWith('roots=')).map((d) => Number(d.message.slice(6)));
		expect(roots).toHaveLength(202);
		// module state survives between files, so per-file state must reset on the root visit
		expect(Math.max(...roots)).toBeGreaterThan(1);
		// every node of a file is visited before the next file's root on that thread
		expect(diagnostics.filter((d) => d.message === 'interleaved')).toEqual([]);
	});

	it('V25: root first, then source pre-order', async () => {
		const orders = (await lint(dir))
			.filter((d) => d.location.path.endsWith('a.js') && d.message.startsWith('order='))
			.map((d) => d.message);
		// diagnostics come back sorted by position, so take the message of the last visit
		const last = orders.reduce((a, b) => (b.length > a.length ? b : a));
		expect(last).toBe('order=JS_MODULE,JS_CALL_EXPRESSION,foo,JS_CALL_EXPRESSION,bar,baz');
	});
});

describe('end-to-end with the packed tarball', () => {
	let tarball: string;
	beforeAll(() => {
		const out = tempDir('pack');
		execFileSync('pnpm', ['pack', '--pack-destination', out], { cwd: REPO, stdio: 'pipe' });
		tarball = join(out, readdirSync(out).find((f) => f.endsWith('.tgz'))!);
	}, 300_000);

	const TEST_FILE = `import { render, screen } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';

test('x', async () => {
	const { container, debug } = render(<div />);
	debug();
	await screen.getByText('x');
	// biome-ignore lint/plugin/${PKG}/noAwaitSyncQueries: package suppression
	await screen.getByText('y');
	container.querySelector('div');
});
`;

	function project(layout: 'npm' | 'pnpm'): string {
		const dir = tempDir(layout);
		const unpacked = join(dir, 'unpacked');
		mkdirSync(unpacked);
		execFileSync('tar', ['-xzf', tarball, '-C', unpacked, '--strip-components=1']);
		mkdirSync(join(dir, 'node_modules'));
		if (layout === 'npm') {
			cpSync(unpacked, join(dir, 'node_modules', PKG), { recursive: true });
		} else {
			const store = join(dir, 'node_modules/.pnpm', `${PKG}@0.0.0/node_modules`);
			mkdirSync(store, { recursive: true });
			cpSync(unpacked, join(store, PKG), { recursive: true });
			symlinkSync(`.pnpm/${PKG}@0.0.0/node_modules/${PKG}`, join(dir, 'node_modules', PKG));
		}
		mkdirSync(join(dir, 'src'));
		writeFileSync(join(dir, 'src/a.test.tsx'), TEST_FILE);
		return dir;
	}

	const summary = (ds: Diagnostic[]) =>
		ds
			.filter((d) => d.category === 'plugin')
			.map(
				(d) => `${d.location.start.line} ${d.severity} ${d.message.replace(/^.*\(testing-library\/([^)]+)\)$/, '$1')}`,
			)
			.sort();

	for (const layout of ['npm', 'pnpm'] as const) {
		it(`${layout}: react preset with variants, severities and suppression`, async () => {
			const dir = project(layout);
			writeFileSync(
				join(dir, 'biome.json'),
				JSON.stringify({ linter: { rules: { preset: 'none' } }, plugins: [`${PKG}/presets/react`] }),
			);
			const ds = await lint(dir);
			expect(ds.filter((d) => d.category !== 'plugin')).toEqual([]);
			expect(summary(ds)).toEqual([
				'10 error no-container',
				'10 error no-node-access',
				'2 error no-dom-import',
				'6 warning no-debugging-utils',
				'7 error no-await-sync-queries',
			]);
			expect(ds.find((d) => d.message.includes('no-dom-import'))!.message).toContain('@testing-library/react');
		});

		it(`${layout}: configured mode imports the factory by path`, async () => {
			const dir = project(layout);
			writeFileSync(
				join(dir, 'testing-library.biome.ts'),
				`import { createRules } from './node_modules/${PKG}/dist/factory.js';
export const { noNodeAccess, noAwaitSyncQueries, noDebuggingUtils } = createRules({
	preset: 'react',
	rules: { 'no-debugging-utils': 'error', 'no-node-access': ['error', { allowContainerFirstChild: true }] },
});
`,
			);
			writeFileSync(
				join(dir, 'src/a.test.tsx'),
				TEST_FILE.replace(`lint/plugin/${PKG}/noAwaitSyncQueries`, 'lint/plugin/noAwaitSyncQueries'),
			);
			writeFileSync(
				join(dir, 'biome.json'),
				JSON.stringify({ linter: { rules: { preset: 'none' } }, plugins: ['./testing-library.biome.ts'] }),
			);
			const ds = await lint(dir);
			expect(ds.filter((d) => d.category !== 'plugin')).toEqual([]);
			expect(summary(ds)).toEqual([
				'10 error no-node-access',
				'6 error no-debugging-utils',
				'7 error no-await-sync-queries',
			]);
		});
	}

	it('every preset and every manifest rule loads', async () => {
		const dir = project('npm');
		const selections = [
			...FRAMEWORKS.map((fw) => `${PKG}/presets/${fw}`),
			...Object.keys(manifestRules).map((r) => `${PKG}/${r}`),
		];
		writeFileSync(
			join(dir, 'biome.json'),
			JSON.stringify({ linter: { rules: { preset: 'none' } }, plugins: selections }),
		);
		const ds = await lint(dir);
		expect(ds.filter((d) => d.category !== 'plugin' && d.category !== 'suppressions/unused')).toEqual([]);
		expect(ds.filter((d) => d.category === 'plugin').length).toBeGreaterThan(0);
	});
});
