// eslint-disable → biome-ignore codemod for testing-library rules (pure; no Biome runtime).
import RULE_MAP from './rule-map.json';

export const PACKAGE = '@g07cha/biome-plugin-testing-library';
export const BIN = 'biome-plugin-testing-library';

export interface CommentMigrationOptions {
	/** `package`: `lint/plugin/biome-plugin-testing-library/<rule>`; `configured`: `lint/plugin/<rule>`. */
	mode?: 'package' | 'configured';
	/** Package mode: the preset in use, to name option variants (`noDomImport.react`). */
	preset?: string;
	/** Explanation used when the eslint comment has no `-- description`. */
	defaultReason?: string;
}

export interface CommentMigrationResult {
	code: string;
	/** Number of eslint directives rewritten. */
	changed: number;
	warnings: string[];
}

interface RuleNames {
	name: string;
	biomeName: string;
	variants: Record<string, string>;
}
const BY_NAME = new Map((RULE_MAP as RuleNames[]).map((r) => [r.name, r]));

const DIRECTIVE = /(\/\/|\/\*)\s*eslint-(disable-next-line|disable-line|disable|enable)(?=[\s*]|$)([^\n]*?)(\*\/)?\s*$/;

interface Directive {
	kind: 'disable-next-line' | 'disable-line' | 'disable' | 'enable';
	/** Column where the comment starts. */
	start: number;
	block: boolean;
	rules: string[];
	reason: string | undefined;
}

function parseDirective(line: string): Directive | undefined {
	const m = DIRECTIVE.exec(line);
	if (!m || m.index === undefined) return undefined;
	const block = m[1] === '/*';
	if (block && !m[4]) return undefined; // multi-line block comments aren't handled
	let body = m[3]!; // `([^\n]*?)` always participates in the match
	let reason: string | undefined;
	const dash = body.search(/\s--\s/);
	if (dash >= 0) {
		reason =
			body
				.slice(dash)
				.replace(/^\s--\s/, '')
				.trim() || undefined;
		body = body.slice(0, dash);
	}
	const rules = body
		.split(',')
		.map((r) => r.trim())
		.filter(Boolean);
	return { kind: m[2] as Directive['kind'], start: m.index, block, rules, reason };
}

function eslintComment(d: Directive, rules: string[]): string {
	const reason = d.reason ? ` -- ${d.reason}` : '';
	const text = `eslint-${d.kind} ${rules.join(', ')}${reason}`;
	return d.block ? `/* ${text} */` : `// ${text}`;
}

/** Rewrites testing-library eslint directives in one source file. */
export function migrateComments(source: string, options: CommentMigrationOptions = {}): CommentMigrationResult {
	const mode = options.mode ?? 'package';
	const prefix = mode === 'package' ? `lint/plugin/${PACKAGE}/` : 'lint/plugin/';
	const defaultReason = options.defaultReason ?? 'migrated from eslint-disable';
	const warnings: string[] = [];
	const eol = source.includes('\r\n') ? '\r\n' : '\n';
	const lines = source.split(/\r?\n/);
	const out: string[] = [];
	let changed = 0;
	let seenCode = false;
	/** Rules currently suppressed by an emitted `biome-ignore-start`, with their category text. */
	const open = new Map<string, string>();

	const category = (rule: string, lineNo: number): string | undefined => {
		const names = BY_NAME.get(rule.slice('testing-library/'.length));
		if (!names) {
			warnings.push(`line ${lineNo}: unknown rule ${rule}, left as is`);
			return undefined;
		}
		const variant = mode === 'package' && options.preset ? names.variants[options.preset] : undefined;
		return `${prefix}${variant ?? names.biomeName}`;
	};

	const laterEnables = (from: number, rule: string): boolean =>
		lines.slice(from + 1).some((l) => {
			const d = parseDirective(l);
			return d?.kind === 'enable' && (d.rules.length === 0 || d.rules.includes(rule));
		});

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]!;
		const lineNo = i + 1;
		const d = parseDirective(line);
		const trimmed = line.trim();
		const isCommentOnly =
			trimmed === '' || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*');

		if (!d) {
			out.push(line);
			if (!isCommentOnly) seenCode = true;
			continue;
		}
		const tl = d.rules.filter((r) => r.startsWith('testing-library/'));
		const others = d.rules.filter((r) => !r.startsWith('testing-library/'));
		const indent = /^\s*/.exec(line)![0];
		const before = line.slice(0, d.start);
		const codeBefore = before.trim() !== '';

		if (d.kind === 'enable') {
			const ending = d.rules.length === 0 ? [...open.keys()] : tl.filter((r) => open.has(r));
			if (ending.length === 0) {
				out.push(line);
				continue;
			}
			const cats = ending.map((r) => open.get(r)!);
			for (const r of ending) open.delete(r);
			out.push(`${indent}// biome-ignore-end ${cats.join(' ')}: ${defaultReason}`);
			const rest = d.rules.length === 0 ? d.rules : others;
			if (d.rules.length === 0 || rest.length)
				out.push(d.rules.length === 0 ? line : `${before}${eslintComment(d, rest)}`);
			changed++;
			continue;
		}

		if (tl.length === 0) {
			if (d.rules.length === 0 && (d.kind === 'disable' || d.kind === 'disable-next-line')) {
				warnings.push(
					`line ${lineNo}: eslint-${d.kind} without rules disables testing-library rules too; not migrated`,
				);
			}
			out.push(line);
			if (codeBefore) seenCode = true;
			continue;
		}
		const cats = tl.map((r) => [r, category(r, lineNo)] as const).filter((c): c is [string, string] => !!c[1]);
		const unknown = tl.filter((r) => !cats.some(([k]) => k === r));
		const keep = [...others, ...unknown];
		if (cats.length === 0) {
			out.push(line);
			continue;
		}
		const reason = d.reason ?? defaultReason;
		const catText = cats.map(([, c]) => c).join(' ');
		changed++;

		switch (d.kind) {
			case 'disable-next-line': {
				if (codeBefore) {
					warnings.push(`line ${lineNo}: eslint-disable-next-line after code; not migrated`);
					out.push(line);
					changed--;
					break;
				}
				out.push(`${indent}// biome-ignore ${catText}: ${reason}`);
				if (keep.length) out.push(`${indent}${eslintComment(d, keep)}`);
				break;
			}
			case 'disable-line': {
				out.push(`${indent}// biome-ignore ${catText}: ${reason}`);
				const rest = keep.length ? ` ${eslintComment(d, keep)}` : '';
				out.push(`${before.trimEnd()}${rest}`);
				seenCode = true;
				break;
			}
			case 'disable': {
				const toEnd = cats.filter(([r]) => laterEnables(i, r));
				const toAll = cats.filter(([r]) => !laterEnables(i, r));
				if (toAll.length && !seenCode) {
					out.push(`${indent}// biome-ignore-all ${toAll.map(([, c]) => c).join(' ')}: ${reason}`);
				} else {
					toEnd.push(...toAll);
				}
				if (toEnd.length) {
					out.push(`${indent}// biome-ignore-start ${toEnd.map(([, c]) => c).join(' ')}: ${reason}`);
					for (const [r, c] of toEnd) open.set(r, c);
				}
				if (keep.length) out.push(`${indent}${eslintComment(d, keep)}`);
				break;
			}
		}
	}
	if (open.size) {
		const end = `// biome-ignore-end ${[...open.values()].join(' ')}: ${defaultReason}`;
		if (out[out.length - 1] === '') out.splice(out.length - 1, 0, end);
		else out.push(end);
	}
	return { code: out.join(eol), changed, warnings };
}
