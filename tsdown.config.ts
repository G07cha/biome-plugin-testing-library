import { readdirSync } from 'node:fs';
import { defineConfig } from 'tsdown';

// Published entries: the factory (configured mode) and one self-contained file per
// manifest rule (generated into src/entries/rules by tools/generate.ts). Rule files are
// bundled without shared chunks: Biome evaluates each plugin file on its own (V18).
const rules = Object.fromEntries(
	readdirSync('src/entries/rules')
		.filter((f) => f.endsWith('.ts'))
		.map((f) => [`rules/${f.slice(0, -3)}`, `src/entries/rules/${f}`]),
);

const common = {
	format: 'esm',
	target: 'es2020',
	platform: 'neutral',
	deps: { neverBundle: ['@biomejs/runtime/plugin'] },
	outDir: 'dist',
	tsconfig: 'tsconfig.build.json',
	outExtensions: () => ({ js: '.js', dts: '.d.ts' }),
} as const;

export default defineConfig([
	{ ...common, entry: { factory: 'src/factory.ts' }, dts: true, clean: true },
	{ ...common, entry: { cli: 'src/cli/index.ts' }, platform: 'node', dts: false, clean: false },
	...Object.entries(rules).map(([name, file]) => ({
		...common,
		entry: { [name]: file },
		dts: false,
		clean: false,
		minify: true,
	})),
]);
