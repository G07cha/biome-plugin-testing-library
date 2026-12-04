import type { Node } from '../cst/nav';
import type { Rule, SemanticRuleContext, Severity } from './api';
import { instantiateRule, type RuleSpec } from './define';

/**
 * Builds the rule exported by one published entry file (`dist/rules/<name>.js`).
 * Package mode has no settings (Aggressive Reporting); use `createRules()` for settings.
 */
export function ruleEntry(
	spec: RuleSpec,
	severity: Severity,
	options?: readonly unknown[],
): Rule<Node, SemanticRuleContext> {
	return instantiateRule(spec, { severity, options, settings: {}, messageSuffix: true, fixKind: 'unsafe' });
}
