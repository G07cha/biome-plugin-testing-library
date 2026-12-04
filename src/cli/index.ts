#!/usr/bin/env node
// biome-plugin-testing-library CLI: migration helpers from eslint-plugin-testing-library.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { migrateComments, PACKAGE } from './comments';
import { buildConfiguredModule, type EslintPrintedConfig } from './migrate';

const USAGE = `Usage:
  ${PACKAGE} migrate [--file <test file>] [--config <print-config.json>] [--out <file>] [--force]
      Writes a configured-mode plugin file (default: testing-library.biome.ts) from the ESLint config
      resolved for <test file> (runs \`npx eslint --print-config <file>\`), or from a saved JSON.

  ${PACKAGE} migrate-comments [--mode package|configured] [--preset <framework>] [--dry-run] <paths...>
      Rewrites \`eslint-disable*\` comments for testing-library rules into \`biome-ignore*\` comments.
`;

type Flags = Record<string, string | true>;

function parseArgs(argv: string[]): { flags: Flags; positional: string[] } {
	const flags: Flags = {};
	const positional: string[] = [];
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]!;
		if (!a.startsWith('--')) {
			positional.push(a);
			continue;
		}
		const [key, inline] = a.slice(2).split('=', 2) as [string, string | undefined];
		if (inline !== undefined) flags[key] = inline;
		else if (argv[i + 1] && !argv[i + 1]!.startsWith('--') && !['dry-run', 'force', 'help'].includes(key)) {
			flags[key] = argv[++i]!;
		} else flags[key] = true;
	}
	return { flags, positional };
}

const SOURCE_FILE = /\.(?:[cm]?[jt]sx?)$/;

function* walk(path: string): Generator<string> {
	const st = statSync(path);
	if (st.isFile()) {
		if (SOURCE_FILE.test(path)) yield path;
		return;
	}
	for (const name of readdirSync(path)) {
		if (name === 'node_modules' || name.startsWith('.')) continue;
		yield* walk(join(path, name));
	}
}

function str(flag: string | true | undefined): string | undefined {
	return typeof flag === 'string' ? flag : undefined;
}

function migrate(flags: Flags): number {
	let config: EslintPrintedConfig;
	const configPath = str(flags.config);
	const file = str(flags.file);
	if (configPath) {
		config = JSON.parse(readFileSync(configPath, 'utf8'));
	} else if (file) {
		const out = execFileSync('npx', ['--no-install', 'eslint', '--print-config', file], { encoding: 'utf8' });
		config = JSON.parse(out);
	} else {
		console.error('migrate: pass --file <a test file> or --config <print-config.json>\n');
		console.error(USAGE);
		return 2;
	}
	const outPath = resolve(str(flags.out) ?? 'testing-library.biome.ts');
	if (existsSync(outPath) && !flags.force) {
		console.error(`migrate: ${relative(process.cwd(), outPath)} exists (use --force to overwrite)`);
		return 1;
	}
	const factory = relative(dirname(outPath), resolve(`node_modules/${PACKAGE}/dist/factory.js`));
	const result = buildConfiguredModule(config, factory.startsWith('.') ? factory : `./${factory}`);
	for (const w of result.warnings) console.warn(`warning: ${w}`);
	writeFileSync(outPath, result.source);
	const rel = relative(process.cwd(), outPath);
	console.log(`wrote ${rel} (${result.exports.length} rules)\n`);
	console.log('Add it to biome.json:\n');
	console.log(
		JSON.stringify(
			{ plugins: [{ path: `./${rel}`, includes: ['**/*.{test,spec}.{js,jsx,ts,tsx}', '**/__tests__/**'] }] },
			null,
			2,
		),
	);
	console.log(`\nThen run \`npx ${PACKAGE} migrate-comments --mode configured <src>\` for eslint-disable comments.`);
	return 0;
}

function migrateCommentsCommand(flags: Flags, paths: string[]): number {
	if (!paths.length) {
		console.error(USAGE);
		return 2;
	}
	const mode = str(flags.mode) ?? 'package';
	if (mode !== 'package' && mode !== 'configured') {
		console.error(`migrate-comments: --mode must be "package" or "configured"`);
		return 2;
	}
	const preset = str(flags.preset);
	let files = 0;
	let directives = 0;
	for (const p of paths) {
		for (const file of walk(p)) {
			const source = readFileSync(file, 'utf8');
			if (!source.includes('eslint-')) continue;
			const result = migrateComments(source, { mode, ...(preset ? { preset } : {}) });
			for (const w of result.warnings) console.warn(`${file}: ${w}`);
			if (!result.changed) continue;
			files++;
			directives += result.changed;
			if (!flags['dry-run']) writeFileSync(file, result.code);
			console.log(`${flags['dry-run'] ? 'would update' : 'updated'} ${file} (${result.changed})`);
		}
	}
	console.log(`${directives} directive(s) in ${files} file(s)`);
	return 0;
}

export function main(argv: string[]): number {
	const [command, ...rest] = argv;
	const { flags, positional } = parseArgs(rest);
	switch (command) {
		case 'migrate':
			return migrate(flags);
		case 'migrate-comments':
			return migrateCommentsCommand(flags, positional);
		default:
			console.log(USAGE);
			return command === undefined || command === '--help' || command === 'help' ? 0 : 2;
	}
}

process.exitCode = main(process.argv.slice(2));
