import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../../src/cli/main.ts';

const eslint = vi.hoisted(() => ({ printConfig: '{}' }));
vi.mock('node:child_process', () => ({ execFileSync: vi.fn(() => eslint.printConfig) }));

let dir: string;
let cwd: string;
let out: string[];

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'tl-cli-'));
	cwd = process.cwd();
	process.chdir(dir);
	out = [];
	for (const m of ['log', 'warn', 'error'] as const) {
		vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	}
});
afterEach(() => {
	process.chdir(cwd);
	vi.restoreAllMocks();
	rmSync(dir, { recursive: true, force: true });
});

describe('cli main', () => {
	it('prints usage for help and unknown commands', () => {
		expect(main([])).toBe(0);
		expect(main(['help'])).toBe(0);
		expect(main(['nope'])).toBe(2);
		expect(out.join('\n')).toContain('migrate-comments');
	});

	it('migrate writes a configured-mode file from a saved print-config', () => {
		writeFileSync(
			'print-config.json',
			JSON.stringify({ rules: { 'testing-library/no-container': 'error' }, settings: { 'testing-library/bogus': 1 } }),
		);
		mkdirSync('config');
		expect(main(['migrate', '--config', 'print-config.json', '--out=config/tl.biome.ts'])).toBe(0);
		const written = readFileSync('config/tl.biome.ts', 'utf8');
		expect(written).toContain("from '../node_modules/@g07cha/biome-plugin-testing-library/dist/factory.js'");
		expect(written).toContain('noContainer');
		expect(out.join('\n')).toContain('unknown setting testing-library/bogus');
		// refuses to overwrite without --force
		expect(main(['migrate', '--config', 'print-config.json', '--out', 'config/tl.biome.ts'])).toBe(1);
		expect(main(['migrate', '--config', 'print-config.json', '--out', 'config/tl.biome.ts', '--force'])).toBe(0);
	});

	it('migrate defaults to testing-library.biome.ts next to the cwd', () => {
		writeFileSync('c.json', JSON.stringify({ rules: {} }));
		expect(main(['migrate', '--config', 'c.json'])).toBe(0);
		expect(readFileSync('testing-library.biome.ts', 'utf8')).toContain(
			"from './node_modules/@g07cha/biome-plugin-testing-library/dist/factory.js'",
		);
	});

	it('migrate requires --file or --config', () => {
		expect(main(['migrate'])).toBe(2);
	});

	it('migrate-comments rewrites files under directories, honouring --dry-run and skipping node_modules', () => {
		mkdirSync('src/nested', { recursive: true });
		mkdirSync('node_modules/x', { recursive: true });
		const src = '// eslint-disable-next-line testing-library/no-container\nx();\n';
		writeFileSync('src/nested/a.test.tsx', src);
		writeFileSync('src/b.md', src);
		writeFileSync('src/plain.ts', 'y();\n');
		writeFileSync('node_modules/x/c.js', src);

		expect(main(['migrate-comments', '--dry-run', 'src'])).toBe(0);
		expect(readFileSync('src/nested/a.test.tsx', 'utf8')).toBe(src);
		expect(out.join('\n')).toContain('would update');

		expect(main(['migrate-comments', '--mode', 'configured', 'src', 'node_modules/x/c.js'])).toBe(0);
		expect(readFileSync('src/nested/a.test.tsx', 'utf8')).toContain('// biome-ignore lint/plugin/noContainer:');
		expect(readFileSync('src/b.md', 'utf8')).toBe(src);
		expect(readFileSync('node_modules/x/c.js', 'utf8')).toContain('biome-ignore'); // explicit file paths are processed
	});

	it('migrate-comments passes --preset and reports warnings', () => {
		writeFileSync(
			'a.test.ts',
			'// eslint-disable-next-line testing-library/no-dom-import\nimport "@testing-library/dom";\n/* eslint-disable */\n',
		);
		expect(main(['migrate-comments', '--preset', 'react', 'a.test.ts'])).toBe(0);
		expect(readFileSync('a.test.ts', 'utf8')).toContain('@g07cha/biome-plugin-testing-library/noDomImport.react:');
		expect(out.join('\n')).toContain('without rules');
	});

	it('migrate-comments validates arguments', () => {
		expect(main(['migrate-comments'])).toBe(2);
		expect(main(['migrate-comments', '--mode', 'bogus', '.'])).toBe(2);
	});
	it('migrate --file reads the config resolved by eslint --print-config', async () => {
		const { execFileSync } = await import('node:child_process');
		eslint.printConfig = JSON.stringify({ rules: { 'testing-library/no-container': ['error'] } });
		expect(main(['migrate', '--file', 'src/a.test.ts'])).toBe(0);
		expect(execFileSync).toHaveBeenCalledWith('npx', ['--no-install', 'eslint', '--print-config', 'src/a.test.ts'], {
			encoding: 'utf8',
		});
		expect(readFileSync('testing-library.biome.ts', 'utf8')).toContain('noContainer');
	});

	it('migrate-comments skips dot directories and reports files without changes', () => {
		mkdirSync('src/.cache', { recursive: true });
		const src = '// eslint-disable-next-line testing-library/no-container\nx();\n';
		writeFileSync('src/.cache/a.test.ts', src);
		writeFileSync('src/b.test.ts', '// eslint-disable-next-line no-console\nx();\n');
		expect(main(['migrate-comments', 'src'])).toBe(0);
		expect(readFileSync('src/.cache/a.test.ts', 'utf8')).toBe(src);
		expect(out.join('\n')).toContain('0 directive(s) in 0 file(s)');
	});

	it('runs main from the bin entry with the process arguments', async () => {
		const argv = process.argv;
		process.argv = ['node', 'cli', 'help'];
		try {
			vi.resetModules();
			await import('../../src/cli/index.ts');
			expect(process.exitCode).toBe(0);
			expect(out.join('\n')).toContain('Usage:');
		} finally {
			process.argv = argv;
			process.exitCode = undefined;
		}
	});
});
