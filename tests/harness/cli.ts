// Usage: node tests/harness/cli.ts <rule> [--filter=<substring>] [--show=N] [--keep] [--ids=a,b]
// Replays the upstream fixtures of one rule through Biome and prints a parity report.
import { formatFailure, loadDeviations, loadInvalidJs, loadUpstreamCases, runCases, summarize } from './harness.ts';

const args = process.argv.slice(2);
const rule = args.find((a) => !a.startsWith('--'));
if (!rule) {
	console.error('usage: node tests/harness/cli.ts <rule> [--filter=s] [--show=N] [--keep] [--ids=a,b]');
	process.exit(2);
}
const flag = (name: string) =>
	args
		.find((a) => a.startsWith(`--${name}=`))
		?.split('=')
		.slice(1)
		.join('=');
const toCamel = (s: string) => s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

let cases = loadUpstreamCases(rule);
const filter = flag('filter');
if (filter) cases = cases.filter((c) => c.code.includes(filter) || c.id.includes(filter));
const ids = flag('ids');
if (ids) {
	const set = new Set(ids.split(','));
	cases = cases.filter((c) => set.has(c.id) || set.has(c.id.split('/').slice(1).join('/')));
}

const start = Date.now();
const results = await runCases(cases, {
	rule,
	biomeName: toCamel(rule),
	keepTmp: args.includes('--keep'),
	invalidJs: loadInvalidJs(rule),
});
const report = summarize(rule, results, loadDeviations(rule));
const show = Number(flag('show') ?? 10);
for (const r of report.unexpected.slice(0, show)) console.log(`${formatFailure(r)}\n`);
console.log(
	JSON.stringify({
		rule,
		total: report.total,
		pass: report.pass,
		unexpectedFailures: report.unexpected.length,
		listedDeviations: report.deviations,
		invalidJs: report.invalidJs,
		staleDeviations: report.stale,
		fix: `${report.fixPass}/${report.fixTotal}`,
		fixByteExact: `${report.fixByteExact}/${report.fixTotal}`,
		seconds: (Date.now() - start) / 1000,
	}),
);
process.exit(report.unexpected.length || report.stale.length ? 1 : 0);
