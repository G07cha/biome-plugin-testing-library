import type { Node } from './cst/nav';
import { INTERNAL_RULES, RULES } from './rules/index';
import type { Rule, SemanticRuleContext, Severity } from './runtime/api';
import { FRAMEWORKS, type Framework, instantiateRule, type RuleSpec } from './runtime/define';
import { type TestingLibrarySettings, validateSettings } from './testing-library/settings';

export { RULES } from './rules/index';
export type { Framework, RuleSpec } from './runtime/define';
export type { TestingLibrarySettings } from './testing-library/settings';

/** ESLint-style severity, or a Biome severity. */
export type SeverityInput = 'off' | 'warn' | 'error' | 0 | 1 | 2 | 'warning' | 'info' | 'information';
export type RuleEntry = SeverityInput | [SeverityInput, ...unknown[]];

export interface CreateRulesConfig {
	/** Start from an upstream framework preset. */
	preset?: Framework;
	/** Shared settings (`testing-library/utils-module`, `custom-renders`, `custom-queries`). */
	settings?: TestingLibrarySettings;
	/** Rule configuration keyed by upstream name (`no-node-access`) or Biome name (`noNodeAccess`). */
	rules?: Record<string, RuleEntry>;
	/** Append ` (testing-library/<rule>)` to messages (default `true`; Biome doesn't show plugin rule names). */
	messageSuffix?: boolean;
	/** Kind of the fixes (default `unsafe`: every fix changes runtime behaviour). */
	fixKind?: 'safe' | 'unsafe';
}

export type TestingLibraryRules = Record<string, Rule<Node, SemanticRuleContext>>;

const BY_NAME = new Map<string, RuleSpec>();
for (const spec of [...RULES, ...INTERNAL_RULES]) {
	BY_NAME.set(spec.name, spec);
	BY_NAME.set(spec.biomeName, spec);
}

export function findRule(name: string): RuleSpec | undefined {
	return BY_NAME.get(name.replace(/^testing-library\//, ''));
}

function toSeverity(input: SeverityInput, where: string): Severity | null {
	switch (input) {
		case 'off':
		case 0:
			return null;
		case 'warn':
		case 'warning':
		case 1:
			return 'warning';
		case 'error':
		case 2:
			return 'error';
		case 'info':
		case 'information':
			return 'information';
		default:
			throw new TypeError(`testing-library: invalid severity ${JSON.stringify(input)} for ${where}`);
	}
}

/**
 * Creates configured rules. Export the result with
 * `export const { noNodeAccess, … } = createRules({ … })`.
 */
export function createRules(config: CreateRulesConfig = {}): TestingLibraryRules {
	if (config.preset && !FRAMEWORKS.includes(config.preset)) {
		throw new TypeError(`testing-library: unknown preset "${config.preset}"`);
	}
	const settings = validateSettings(config.settings);
	const selected = new Map<RuleSpec, { severity: Severity; options: unknown[] | undefined }>();

	if (config.preset) {
		for (const spec of RULES) {
			if (spec.pending) continue;
			const entry = spec.recommended[config.preset];
			if (!entry) continue;
			const [level, ...options] = Array.isArray(entry) ? entry : [entry];
			selected.set(spec, {
				severity: level === 'warn' ? 'warning' : 'error',
				options: options.length ? options : undefined,
			});
		}
	}
	for (const [name, entry] of Object.entries(config.rules ?? {})) {
		const spec = findRule(name);
		if (!spec) throw new TypeError(`testing-library: unknown rule "${name}"`);
		const [sev, ...options] = Array.isArray(entry) ? entry : [entry];
		const severity = toSeverity(sev as SeverityInput, name);
		if (severity === null) selected.delete(spec);
		else selected.set(spec, { severity, options: options.length ? options : undefined });
	}

	const out: TestingLibraryRules = {};
	for (const [spec, { severity, options }] of selected) {
		out[spec.biomeName] = instantiateRule(spec, {
			severity,
			options,
			settings,
			messageSuffix: config.messageSuffix ?? true,
			fixKind: config.fixKind ?? 'unsafe',
		});
	}
	return out;
}
