// Bundle-size budget (§4.8): ≤ 30 KB per published rule entry, factory ≤ 400 KB.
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
	const limit = file.includes('/rules/') ? 30 : 400;
	const ok = kb <= limit;
	if (!ok) failed = true;
	console.log(`${ok ? '✓' : '✗'} ${file.slice(dist.length).padEnd(50)} ${kb.toFixed(1)} KB (limit ${limit} KB)`);
}
process.exit(failed ? 1 : 0);
