import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
let total = 0,
	valid = 0,
	invalid = 0,
	withFix = 0,
	problems = 0;
const configs = new Set();
for (const f of readdirSync(dir)
	.filter((f) => f.endsWith('.json'))
	.sort()) {
	const { cases } = JSON.parse(readFileSync(join(dir, f), 'utf8'));
	const p = cases.filter((c) => c.selfCheckProblems);
	problems += p.length;
	for (const c of cases) {
		total++;
		c.kind === 'valid' ? valid++ : invalid++;
		if (c.golden.output != null) withFix++;
		configs.add(JSON.stringify([f, c.options, c.settings]));
	}
	console.log(
		`${f.padEnd(42)} ${String(cases.length).padStart(5)}${p.length ? `  SELF-CHECK PROBLEMS: ${p.length} e.g. ${p[0].id}: ${p[0].selfCheckProblems.join('; ')}` : ''}`,
	);
}
console.log(
	`total ${total} (valid ${valid}, invalid ${invalid}), with fix output ${withFix}, unique configs ${configs.size}, self-check problems ${problems}`,
);
