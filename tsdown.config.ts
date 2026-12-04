import { defineConfig } from 'tsdown';

// Published entries: the factory (configured mode) and one file per rule/preset
// (generated into src/entries by tools/generate.ts).
export default defineConfig({
	entry: ['src/factory.ts', 'src/entries/**/*.ts'],
	format: 'esm',
	target: 'es2020',
	platform: 'neutral',
	dts: { entry: ['src/factory.ts'] },
	external: ['@biomejs/runtime/plugin'],
	outDir: 'dist',
	clean: true,
	unbundle: false,
});
