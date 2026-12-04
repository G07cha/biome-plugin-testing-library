// Regenerates tests/fixtures/invalid-js.json: upstream cases Biome can't parse (V26).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadUpstreamCases, REPO } from '../tests/harness/harness.ts';

const dir = mkdtempSync(join(tmpdir(), 'tl-invalid-js-'));
const idOf = new Map<string, string>();
let n = 0;
for (const f of readdirSync(join(REPO, 'tests/fixtures/upstream')).filter((f) => f.endsWith('.json'))) {
	for (const c of loadUpstreamCases(f.replace(/\.json$/, ''))) {
		const base = c.filename.replace(/^\/+/, '').replace(/\.(jsx?|tsx?|mjs|cjs)$/, '');
		const rel = `c${n++}/${base}.tsx`;
		mkdirSync(dirname(join(dir, 'cases', rel)), { recursive: true });
		writeFileSync(join(dir, 'cases', rel), c.code);
		idOf.set(`cases/${rel}`, c.id);
	}
}
writeFileSync(
	join(dir, 'biome.json'),
	JSON.stringify({
		root: true,
		vcs: { enabled: false },
		linter: { enabled: true, rules: { preset: 'none' } },
		formatter: { enabled: false },
		assist: { enabled: false },
	}),
);
let out = '';
try {
	out = execFileSync(
		join(REPO, 'node_modules/.bin/biome'),
		['lint', '--reporter=json', '--max-diagnostics=none', 'cases'],
		{ cwd: dir, encoding: 'utf8', maxBuffer: 1 << 30 },
	);
} catch (e) {
	out = (e as { stdout: string }).stdout;
}
const line = out.split('\n').find((l) => l.startsWith('{"summary"')) as string;
const bad = new Set<string>();
for (const d of JSON.parse(line).diagnostics as { category: string; location?: { path?: string } }[]) {
	if (d.category.startsWith('parse') && d.location?.path) bad.add(idOf.get(d.location.path) as string);
}
const ids = [...bad].sort();
writeFileSync(join(REPO, 'tests/fixtures/invalid-js.json'), `${JSON.stringify(ids, null, '\t')}\n`);
rmSync(dir, { recursive: true, force: true });
console.log(`${ids.length} invalid-js cases out of ${n}`);
