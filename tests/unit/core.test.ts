// Node tests of the rule runtime (define/entry/options), settings, factory and pure nav helpers.
// `@biomejs/runtime/plugin` is the stub of tests/harness/runtime-stub.ts: kind sets match on `kind`.
import { afterEach, describe, expect, it } from 'vitest';
import { unquote } from '../../src/cst/nav.ts';
import { createRules, RULES } from '../../src/factory.ts';
import {
	defineTestingLibraryRule,
	instantiateRule,
	type RuleContext,
	type RuleSpec,
	validateRuleOptions,
} from '../../src/runtime/define.ts';
import { ruleEntry } from '../../src/runtime/entry.ts';
import { applyDefault, validate } from '../../src/runtime/options.ts';
import { validateSettings } from '../../src/testing-library/settings.ts';

const NONE = { dom: false, angular: false, react: false, vue: false, svelte: false, marko: false } as const;

function testSpec(calls: { contexts: RuleContext<readonly unknown[]>[]; visited: string[] }): RuleSpec {
	return defineTestingLibraryRule({
		name: 'test-rule',
		biomeName: 'testRule',
		description: 'test',
		recommended: NONE,
		messages: { m: 'message' },
		defaultOptions: [],
		visit: ['JS_MODULE', 'JS_CALL_EXPRESSION'],
		create(context) {
			calls.contexts.push(context);
			return (node) => void calls.visited.push(node.kind);
		},
	});
}

const fakeRoot = (text: string) => ({ kind: 'JS_MODULE', text, descendants: () => [] });
const fakeContext = (
	filePath: string,
	{ embedding = 'none', language = 'typescript', definitionFile = false } = {},
) => ({
	filePath,
	model: {},
	sourceType: { embeddingKind: { kind: embedding }, language: { kind: language, definitionFile } },
});
const config = { severity: 'error', options: undefined, settings: {}, messageSuffix: true, fixKind: 'unsafe' } as const;

// the stub's defineRule returns `{ query, run }`
type StubRule = { run: (node: any, ctx: any) => void };

describe('instantiateRule', () => {
	it('visits the root first, then the requested kinds, sharing per-file facts between rules', () => {
		const calls = { contexts: [] as RuleContext<readonly unknown[]>[], visited: [] as string[] };
		const a = instantiateRule(testSpec(calls), config) as unknown as StubRule;
		const b = instantiateRule(testSpec(calls), config) as unknown as StubRule;
		const root = fakeRoot('x()');
		const ctx = fakeContext('a.test.ts');
		a.run(root, ctx);
		a.run({ kind: 'JS_CALL_EXPRESSION' }, ctx);
		b.run(root, ctx);
		expect(calls.visited).toEqual(['JS_MODULE', 'JS_CALL_EXPRESSION', 'JS_MODULE']);
		const [first, second] = calls.contexts;
		expect(second?.file).toBe(first?.file);
		// another file (or other settings) gets its own FileContext
		b.run(fakeRoot('y()'), ctx);
		expect(calls.contexts[2]?.file).not.toBe(first?.file);
	});

	it('skips embedded snippets and TypeScript declaration files', () => {
		const calls = { contexts: [] as RuleContext<readonly unknown[]>[], visited: [] as string[] };
		const rule = instantiateRule(testSpec(calls), config) as unknown as StubRule;
		rule.run(fakeRoot('x()'), fakeContext('a.vue', { embedding: 'vue' }));
		rule.run({ kind: 'JS_CALL_EXPRESSION' }, fakeContext('a.vue', { embedding: 'vue' }));
		rule.run(fakeRoot('x()'), fakeContext('a.d.ts', { definitionFile: true }));
		expect(calls.contexts).toHaveLength(0);
		expect(calls.visited).toEqual([]);
		rule.run(fakeRoot('x()'), fakeContext('a.js', { language: 'javascript', definitionFile: true }));
		expect(calls.contexts).toHaveLength(1);
	});

	it('rejects unknown message ids', () => {
		const calls = { contexts: [] as RuleContext<readonly unknown[]>[], visited: [] as string[] };
		const rule = instantiateRule(testSpec(calls), config) as unknown as StubRule;
		rule.run(fakeRoot('z()'), fakeContext('a.test.ts'));
		const root = fakeRoot('z()') as never;
		expect(() => calls.contexts[0]?.report({ node: root, messageId: 'nope' })).toThrow('unknown messageId nope');
	});

	it('ruleEntry builds a package-mode rule', () => {
		const calls = { contexts: [] as RuleContext<readonly unknown[]>[], visited: [] as string[] };
		const rule = ruleEntry(testSpec(calls), 'warning') as unknown as StubRule;
		rule.run(fakeRoot('w()'), fakeContext('a.test.ts'));
		expect(calls.contexts[0]?.settings).toEqual({});
	});
});

describe('validateRuleOptions', () => {
	const calls = { contexts: [], visited: [] };
	it('treats a missing schema as no options', () => {
		expect(() => validateRuleOptions(testSpec(calls), [{}])).toThrow('testing-library/test-rule: expected at most 0');
		expect(() => validateRuleOptions(testSpec(calls), [])).not.toThrow();
	});
	it('reports schema errors per option', () => {
		const spec = { ...testSpec(calls), schema: [{ type: 'string' }] };
		expect(() => validateRuleOptions(spec, ['a'])).not.toThrow();
		expect(() => validateRuleOptions(spec, [1])).toThrow('testing-library/test-rule: options[0] must be string');
	});
});

describe('options', () => {
	it('validates types, including integer, null and unions', () => {
		expect(validate(1, { type: 'number' })).toEqual([]);
		expect(validate(1.5, { type: 'integer' })).toEqual(['options must be integer']);
		expect(validate(null, { type: ['string', 'null'] })).toEqual([]);
		expect(validate(true, { type: ['string', 'null'] })).toEqual(['options must be string | null']);
	});
	it('validates enums without a type', () => {
		expect(validate('a', { enum: ['a'] })).toEqual([]);
		expect(validate('b', { enum: ['a', 1] })).toEqual(['options must be one of "a", 1']);
	});
	it('validates array items and object additional properties', () => {
		expect(validate([1, 'x'], { type: 'array', items: { type: 'string' } })).toEqual(['options[0] must be string']);
		const schema = { type: 'object', additionalProperties: { type: 'boolean' } };
		expect(validate({ a: true, b: 1 }, schema)).toEqual(['options.b must be boolean']);
		expect(validate({ a: 1 }, { type: 'object' })).toEqual([]);
		expect(validate({ a: undefined }, { type: 'object', additionalProperties: false })).toEqual([]);
	});
	it('keeps defaults for undefined positions', () => {
		expect(applyDefault([{ a: 1 }, 'b'] as const, [undefined, 'c'])).toEqual([{ a: 1 }, 'c']);
	});
});

describe('settings', () => {
	it('accepts missing settings and skips undefined values', () => {
		expect(validateSettings(undefined)).toEqual({});
		expect(validateSettings(null)).toEqual({});
		expect(
			validateSettings({
				'testing-library/utils-module': undefined,
				'testing-library/custom-renders': undefined,
				'testing-library/custom-queries': [],
			}),
		).toEqual({ 'testing-library/custom-queries': [] });
	});
	it('rejects non-object settings and non-string entries', () => {
		expect(() => validateSettings('x')).toThrow(/must be an object/);
		expect(() => validateSettings({ 'testing-library/custom-queries': [1] })).toThrow(/"off" or an array/);
	});
});

describe('factory', () => {
	const spec = RULES.find((r) => r.recommended.react) as RuleSpec;
	afterEach(() => {
		delete spec.pending;
	});
	it('maps every severity spelling', () => {
		for (const sev of ['info', 'information', 'warn', 'warning', 1, 'error', 2] as const) {
			expect(Object.keys(createRules({ rules: { [spec.name]: sev } }))).toEqual([spec.biomeName]);
		}
		expect(createRules({ rules: { [spec.name]: 0 } })).toEqual({});
		expect(createRules()).toEqual({});
	});
	it('leaves pending rules out of presets', () => {
		spec.pending = true;
		expect(spec.biomeName in createRules({ preset: 'react' })).toBe(false);
	});
});

describe('nav', () => {
	it('unquote strips matching string delimiters only', () => {
		expect(unquote('"a"')).toBe('a');
		expect(unquote("'a'")).toBe('a');
		expect(unquote('`a`')).toBe('a');
		expect(unquote('a')).toBe('a');
		expect(unquote('"')).toBe('"');
		expect(unquote('')).toBe('');
	});
});
