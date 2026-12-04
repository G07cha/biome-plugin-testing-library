// Vitest integration: one `it()` per case, named with upstream provenance (§7.3).
import { beforeAll, describe, expect, it } from 'vitest';
import {
	type CaseResult,
	type ExpectedError,
	formatFailure,
	type HarnessCase,
	loadDeviations,
	loadInvalidJs,
	loadUpstreamCases,
	runCases,
} from './harness.ts';

const toCamel = (s: string) => s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

function registerCases(rule: string, cases: HarnessCase[], invalidJs: ReadonlySet<string>) {
	const deviations = new Map(
		loadDeviations(rule)
			.filter((d) => d.category !== 'invalid-js')
			.map((d) => [d.caseId, d]),
	);
	let results = new Map<string, CaseResult>();
	beforeAll(async () => {
		const list = await runCases(cases, {
			rule,
			biomeName: toCamel(rule),
			bundlePath: process.env.TL_BUNDLE,
			invalidJs,
		});
		results = new Map(list.map((r) => [r.case.id, r]));
	});
	for (const c of cases) {
		const deviation = deviations.get(c.id);
		const title = deviation
			? `${c.id} [deviation: ${deviation.category}]`
			: invalidJs.has(c.id)
				? `${c.id} [invalid-js]`
				: c.id;
		it(title, () => {
			const r = results.get(c.id);
			expect(r, 'case was not run').toBeDefined();
			const result = r as CaseResult;
			if (invalidJs.has(c.id)) {
				expect(result.status, 'listed as invalid-js but Biome parses it').toBe('invalid-js');
				return;
			}
			if (deviation) {
				expect(result.status, `listed deviation (${deviation.category}) now passes: remove it`).toBe('fail');
				return;
			}
			if (result.status !== 'pass') expect.fail(formatFailure(result));
		});
	}
}

/** Replays the upstream fixtures of `rule` (§7.1). */
export function describeUpstreamRule(rule: string): void {
	describe(`${rule} — upstream parity`, () => {
		registerCases(rule, loadUpstreamCases(rule), loadInvalidJs(rule));
	});
}

type ValidCase =
	| string
	| { code: string; options?: unknown[]; settings?: Record<string, unknown>; filename?: string; name?: string };
interface InvalidError {
	message?: string;
	messageId?: string;
	data?: Record<string, unknown>;
	line: number;
	column: number;
	endLine?: number;
	endColumn?: number;
}
interface InvalidCase {
	code: string;
	options?: unknown[];
	settings?: Record<string, unknown>;
	filename?: string;
	name?: string;
	errors: InvalidError[];
	/** Expected fix-point output; `null` = no fix; omitted = not checked. */
	output?: string | null;
}

/** RuleTester-shaped API for Biome-specific cases (§7.3 step 6). */
export class BiomeRuleTester {
	constructor(
		private readonly rule: string,
		private readonly messages: Record<string, string>,
	) {}

	private message(e: InvalidError): string {
		if (e.message) return e.message;
		const template = this.messages[e.messageId ?? ''];
		if (template === undefined) throw new Error(`unknown messageId ${e.messageId}`);
		return template.replace(/\{\{([^{}]+?)\}\}/g, (w, k: string) =>
			e.data && k.trim() in e.data ? String(e.data[k.trim()]) : w,
		);
	}

	run(title: string, { valid = [], invalid = [] }: { valid?: ValidCase[]; invalid?: InvalidCase[] }): void {
		const cases: HarnessCase[] = [];
		valid.forEach((v, i) => {
			const c = typeof v === 'string' ? { code: v } : v;
			cases.push({
				id: `${this.rule}/biome/valid/${i}${c.name ? ` ${c.name}` : ''}`,
				kind: 'valid',
				code: c.code,
				filename: c.filename ?? 'MyComponent.test.tsx',
				options: c.options ?? [],
				settings: c.settings ?? {},
				errors: [],
				output: null,
			});
		});
		invalid.forEach((c, i) => {
			cases.push({
				id: `${this.rule}/biome/invalid/${i}${c.name ? ` ${c.name}` : ''}`,
				kind: 'invalid',
				code: c.code,
				filename: c.filename ?? 'MyComponent.test.tsx',
				options: c.options ?? [],
				settings: c.settings ?? {},
				errors: c.errors.map(
					(e): ExpectedError => ({
						message: this.message(e),
						line: e.line,
						column: e.column,
						endLine: e.endLine,
						endColumn: e.endColumn,
					}),
				),
				output: c.output === undefined ? null : c.output,
				skipFix: c.output === undefined,
			});
		});
		describe(`${this.rule} — ${title}`, () => registerCases(this.rule, cases, new Set()));
	}
}
