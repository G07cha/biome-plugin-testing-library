import { describe, expect, it } from 'vitest';
import { PerAnalysis } from '../../src/runtime/define.ts';

describe('PerAnalysis', () => {
	const ruleA = {};
	const ruleB = {};

	it('shares one value between the rules of one analysis', () => {
		const share = new PerAnalysis<number>();
		let created = 0;
		const create = () => ++created;
		expect(share.get('file', ruleA, create)).toBe(1);
		expect(share.get('file', ruleB, create)).toBe(1);
		expect(created).toBe(1);
	});

	it('starts a new value when a rule sees the same file again (re-analysis on the same thread)', () => {
		const share = new PerAnalysis<number>();
		let created = 0;
		const create = () => ++created;
		share.get('file', ruleA, create);
		share.get('file', ruleB, create);
		expect(share.get('file', ruleA, create)).toBe(2);
		expect(share.get('file', ruleB, create)).toBe(2);
		expect(created).toBe(2);
	});

	it('starts a new value for another file', () => {
		const share = new PerAnalysis<string>();
		expect(share.get('a', ruleA, () => 'a')).toBe('a');
		expect(share.get('b', ruleB, () => 'b')).toBe('b');
		expect(share.get('b', ruleA, () => 'stale')).toBe('b');
	});
});
