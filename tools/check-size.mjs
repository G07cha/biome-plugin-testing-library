// Bundle-size budget (§4.8): ≤ 35 KB per published (minified) rule entry, factory ≤ 400 KB.
// The plan's 30 KB estimate became 35 KB once the async rules landed: the shared core is
// ~23 KB and the largest rule ~10 KB. Module-eval cost is measured by the perf benchmark.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
let failed = false;
const walk = (dir) =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
	);
for (const file of walk(dist).filter((f) => f.endsWith('.js') || f.endsWith('.mjs'))) {
	const kb = statSync(file).size / 1024;
	const limit = file.includes('/rules/') ? 35 : 400;
	const ok = kb <= limit;
	if (!ok) failed = true;
	console.log(`${ok ? '✓' : '✗'} ${file.slice(dist.length).padEnd(50)} ${kb.toFixed(1)} KB (limit ${limit} KB)`);
}
process.exit(failed ? 1 : 0);
