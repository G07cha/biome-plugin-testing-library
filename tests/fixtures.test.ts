// Inventory of the upstream parity corpus (§7.2): every upstream rule has fixtures,
// and every rule is either implemented (replayed in tests/rules) or pending.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RULES } from '../src/factory.ts';
import { loadDeviations, REPO } from './harness/harness.ts';

const dir = join(REPO, 'tests/fixtures/upstream');
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
const corpus = files.map(
	(f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as { rule: string; cases: { id: string }[] },
);

describe('upstream corpus', () => {
	it('contains all 17,191 cases (29 rules + fake-rule)', () => {
		expect(files).toHaveLength(30);
		expect(corpus.reduce((n, f) => n + f.cases.length, 0)).toBe(17191);
	});
	it('has unique case ids', () => {
		const ids = corpus.flatMap((f) => f.cases.map((c) => c.id));
		expect(new Set(ids).size).toBe(ids.length);
	});
	it('lists deviations only for existing cases, with a reason', () => {
		const ids = new Set(corpus.flatMap((f) => f.cases.map((c) => c.id)));
		for (const d of loadDeviations()) {
			expect(ids.has(d.caseId), d.caseId).toBe(true);
			expect(d.reason.length).toBeGreaterThan(10);
		}
	});
	it('reports implementation status', () => {
		const implemented = new Set(RULES.filter((r) => !r.pending).map((r) => r.name));
		const pending = corpus.map((f) => f.rule).filter((r) => r !== 'fake-rule' && !implemented.has(r));
		console.info(`rules implemented: ${implemented.size}/29; pending: ${pending.join(', ') || 'none'}`);
		expect(implemented.size + pending.length).toBe(29);
	});
});
