// Stand-in for `@typescript-eslint/rule-tester` while running upstream's test suite.
// Records every RuleTester case and computes golden results with the real upstream rule.

import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const UPSTREAM = process.env.UPSTREAM_DIR;
const OUT = process.env.EXTRACT_OUT;
const req = createRequire(join(UPSTREAM, 'package.json'));
const { Linter } = await import(pathToFileURL(req.resolve('eslint')).href);
const { parser } = await import(pathToFileURL(req.resolve('typescript-eslint')).href);

// JSON can't hold `undefined`; option values that are explicitly undefined matter
// (typescript-eslint's applyDefault keeps them), so they're marked and restored by the harness.
const UNDEFINED = { $undefined: true };
const plain = (v) => JSON.parse(JSON.stringify(v ?? null, (_k, x) => (x === undefined ? UNDEFINED : x)));
const plainSettings = (v) => JSON.parse(JSON.stringify(v ?? null));

function golden(ruleName, rule, tc) {
	const linter = new Linter({ configType: 'flat', cwd: '/' });
	const lo = tc.languageOptions ?? {};
	const config = [
		{
			files: ['**/*', '**'],
			plugins: { tl: { rules: { [ruleName]: rule } } },
			languageOptions: {
				...lo,
				parser: lo.parser ?? parser,
				parserOptions: { ecmaFeatures: { jsx: true }, ...(lo.parserOptions ?? {}) },
			},
			settings: tc.settings ?? {},
			rules: { [`tl/${ruleName}`]: ['error', ...(tc.options ?? [])] },
		},
	];
	const filename = isAbsolute(tc.filename) ? tc.filename : join('/', tc.filename);
	const messages = linter.verify(tc.code, config, { filename });
	const fixed = linter.verifyAndFix(tc.code, config, { filename });
	return {
		errors: messages.map((m) => ({
			ruleId: m.ruleId,
			messageId: m.messageId,
			message: m.message,
			fatal: m.fatal ?? false,
			line: m.line,
			column: m.column,
			endLine: m.endLine,
			endColumn: m.endColumn,
			hasFix: !!m.fix,
		})),
		output: fixed.output !== tc.code ? fixed.output : null,
	};
}

function selfCheck(c) {
	const problems = [];
	const fatal = c.golden.errors.filter((e) => e.fatal);
	if (fatal.length) problems.push(`fatal: ${fatal[0].message}`);
	if (c.kind === 'valid') {
		if (c.golden.errors.length) problems.push(`valid case has ${c.golden.errors.length} errors`);
		return problems;
	}
	const exp = c.expected.errors;
	if (typeof exp === 'number') {
		if (exp !== c.golden.errors.length) problems.push('count');
	} else if (Array.isArray(exp)) {
		if (exp.length !== c.golden.errors.length) problems.push(`count ${exp.length} != ${c.golden.errors.length}`);
		exp.forEach((e, i) => {
			const g = c.golden.errors[i];
			if (!g) return;
			for (const k of ['messageId', 'line', 'column', 'endLine', 'endColumn']) {
				if (e[k] !== undefined && e[k] !== g[k]) problems.push(`error[${i}].${k}: ${e[k]} != ${g[k]}`);
			}
			if (e.data && g.messageId === e.messageId) {
				/* data checked via message interpolation by upstream */
			}
		});
	}
	return problems;
}

export class RuleTester {
	static afterAll = () => {};
	static it = () => {};
	static itOnly = () => {};
	static describe = () => {};
	constructor(config) {
		this.config = config;
	}
	run(ruleName, rule, { valid, invalid }) {
		const cases = [];
		const add = (kind, raw, index) => {
			const tc = typeof raw === 'string' ? { code: raw } : raw;
			const c = {
				id: `${ruleName}/${kind}/${index}`,
				kind,
				code: tc.code,
				filename: tc.filename ?? 'MyComponent.test.js',
				options: plain(tc.options ?? []),
				settings: plainSettings(tc.settings ?? {}),
				languageOptions: tc.languageOptions ? plainSettings({ ...tc.languageOptions, parser: undefined }) : undefined,
				expected:
					kind === 'invalid'
						? { errors: plain(tc.errors), output: tc.output === undefined ? undefined : tc.output }
						: undefined,
			};
			c.golden = golden(ruleName, rule, { ...tc, filename: c.filename });
			const problems = selfCheck(c);
			if (problems.length) c.selfCheckProblems = problems;
			cases.push(c);
		};
		for (const [i, v] of valid.entries()) add('valid', v, i);
		for (const [i, v] of invalid.entries()) add('invalid', v, i);
		mkdirSync(OUT, { recursive: true });
		const file = join(OUT, `${ruleName}.json`);
		writeFileSync(
			file,
			`${JSON.stringify({ rule: ruleName, upstreamCommit: process.env.UPSTREAM_COMMIT, cases }, null, 1)}\n`,
		);
		globalThis.__extracted ??= [];
		globalThis.__extracted.push({
			ruleName,
			count: cases.length,
			problems: cases.filter((c) => c.selfCheckProblems).length,
		});
	}
}
export const noFormat = (s) => s;
