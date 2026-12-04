import { ROOT } from '../cst/kinds';
import { type Element, type Node, resetRangeCache } from '../cst/nav';
import { Fixer } from '../fix/fixer';
import { Detector } from '../testing-library/detector';
import { FileContext } from '../testing-library/file-context';
import type { TestingLibrarySettings } from '../testing-library/settings';
import type { JsNodeByKind, Rule, SemanticModel, SemanticRuleContext, Severity } from './api';
import { ast, defineRule, registerDiagnostic } from './api';
import { applyDefault, type Schema, validate } from './options';
import { interpolate } from './report';

export type Framework = 'dom' | 'angular' | 'react' | 'vue' | 'svelte' | 'marko';
export const FRAMEWORKS: readonly Framework[] = ['dom', 'angular', 'react', 'vue', 'svelte', 'marko'];

export type NodeKind = keyof JsNodeByKind;
export type PresetEntry = 'error' | 'warn' | false | readonly ['error' | 'warn', ...unknown[]];

export interface ReportDescriptor {
	/** Node or token to highlight (the CST equivalent of upstream's ESTree node). */
	node: Element;
	messageId: string;
	data?: Record<string, unknown>;
	/** Builds the fix. Return `false` (or leave the fixer empty) for no fix. */
	fix?: (fixer: Fixer) => undefined | boolean | Fixer;
}

/** Everything a rule's visitor can use for one linted file. */
export interface RuleContext<O extends readonly unknown[]> {
	readonly options: O;
	readonly settings: TestingLibrarySettings;
	readonly file: FileContext;
	readonly detector: Detector;
	readonly model: SemanticModel;
	readonly root: Node;
	readonly filePath: string;
	readonly sourceType: SemanticRuleContext['sourceType'];
	report(descriptor: ReportDescriptor): void;
}

export type Visitor = (node: Node) => void;

export interface RuleSpec<O extends readonly unknown[] = readonly unknown[]> {
	/** Upstream rule name (fixtures, docs, migration). */
	name: string;
	/** Biome (camelCase) rule name, also the export name. */
	biomeName: string;
	/** Entry per upstream framework config; `false` = not in that preset. */
	recommended: Record<Framework, PresetEntry>;
	description: string;
	/** Biome-specific behaviour notes for the docs page (deviations, improvements). */
	notes?: readonly string[];
	messages: Record<string, string>;
	fixable?: boolean;
	defaultOptions: O;
	schema?: readonly Schema[];
	/** Node kinds the visitor is called with (the root is always visited first). */
	visit: readonly NodeKind[];
	/** Not implemented yet: excluded from presets (development only). */
	pending?: boolean;
	/** Internal rules (test-only) are excluded from presets, exports and docs. */
	internal?: boolean;
	/** Run even when no Testing Library module is detected (upstream `skipRuleReportingCheck`). */
	skipRuleReportingCheck?: boolean;
	/**
	 * Source-text prefilter: the rule can only report in a file whose text
	 * contains one of these strings (or matches one of these patterns). Computed
	 * once per configuration; files with escapes run unconditionally.
	 */
	triggers?(config: { options: O; settings: TestingLibrarySettings }): readonly (string | RegExp)[];
	/** Called on the root visit of every file; returns the per-file visitor. */
	create(context: RuleContext<O>): Visitor | undefined;
}

/** Identity function that keeps the option type of a rule spec. */
export function defineTestingLibraryRule<O extends readonly unknown[]>(spec: RuleSpec<O>): RuleSpec<O> {
	return spec;
}

export interface InstantiateOptions {
	severity: Severity;
	options: readonly unknown[] | undefined;
	settings: TestingLibrarySettings;
	messageSuffix: boolean;
	fixKind: 'safe' | 'unsafe';
}

/**
 * One value per analysis of a file, shared by the rules of one module (§4.8).
 * The module outlives a file (it is evaluated once per worker thread, V18) and
 * Biome may analyse an unchanged file again on the same thread, so a matching
 * key alone doesn't identify the analysis: a rule that already took the value
 * marks the start of a new analysis (each rule visits a file's root once).
 */
export class PerAnalysis<T> {
	private current: { key: string; users: Set<object>; value: T } | undefined;

	get(key: string, user: object, create: () => T): T {
		const c = this.current;
		if (c && c.key === key && !c.users.has(user)) {
			c.users.add(user);
			return c.value;
		}
		const value = create();
		this.current = { key, users: new Set([user]), value };
		return value;
	}
}

const sharedFile = new PerAnalysis<FileContext>();

function fileContextFor(
	root: Node,
	ctx: SemanticRuleContext,
	settings: TestingLibrarySettings,
	user: object,
): FileContext {
	const key = `${ctx.filePath}\u0000${JSON.stringify(settings)}\u0000${root.text}`;
	return sharedFile.get(key, user, () => new FileContext(root, ctx.model, settings, ctx.filePath));
}

/** Escapes can spell an identifier or a string without its literal text. */
const ESCAPES = ['\\u', '\\x', '\\\n', '\\\r'];

/** Whether `text` may contain something the rule reports (see `RuleSpec.triggers`). */
export function mayTrigger(text: string, triggers: readonly (string | RegExp)[] | undefined): boolean {
	if (!triggers) return true;
	for (const t of triggers) {
		if (typeof t === 'string' ? text.includes(t) : t.test(text)) return true;
	}
	return ESCAPES.some((e) => text.includes(e));
}

function shouldSkipFile(ctx: SemanticRuleContext): boolean {
	const st = ctx.sourceType;
	if (st.embeddingKind.kind !== 'none') return true;
	if (st.language.kind === 'typescript' && st.language.definitionFile) return true;
	return false;
}

export function validateRuleOptions(spec: RuleSpec, options: readonly unknown[] | undefined): void {
	if (!options || options.length === 0) return;
	const schema = spec.schema ?? [];
	if (options.length > schema.length) {
		throw new TypeError(`testing-library/${spec.name}: expected at most ${schema.length} option(s)`);
	}
	options.forEach((opt, i) => {
		const errors = validate(opt, schema[i] as Schema, `options[${i}]`);
		if (errors.length) throw new TypeError(`testing-library/${spec.name}: ${errors.join('; ')}`);
	});
}

/** Builds the Biome rule for a spec with resolved configuration. */
export function instantiateRule(spec: RuleSpec, config: InstantiateOptions): Rule<Node, SemanticRuleContext> {
	validateRuleOptions(spec, config.options);
	const options = applyDefault(spec.defaultOptions, config.options);
	const suffix = config.messageSuffix ? ` (testing-library/${spec.name})` : '';
	const triggers = spec.triggers?.({ options, settings: config.settings });

	let visitor: Visitor | undefined;
	let active = false;

	const run = (node: Node, ctx: SemanticRuleContext) => {
		if (ROOT.has(node)) {
			resetRangeCache();
			visitor = undefined;
			active = false;
			if (shouldSkipFile(ctx)) return;
			if (!mayTrigger(node.text, triggers)) return;
			const file = fileContextFor(node, ctx, config.settings, run);
			const detector = new Detector(file);
			active = detector.canReportErrors(spec.skipRuleReportingCheck);
			const context: RuleContext<readonly unknown[]> = {
				options,
				settings: config.settings,
				file,
				detector,
				model: ctx.model,
				root: node,
				filePath: ctx.filePath,
				sourceType: ctx.sourceType,
				report(d) {
					const template = spec.messages[d.messageId];
					if (template === undefined) throw new Error(`unknown messageId ${d.messageId}`);
					const message = interpolate(template, d.data) + suffix;
					let fix: Parameters<typeof registerDiagnostic>[3];
					if (d.fix) {
						const fixer = new Fixer();
						const result = d.fix(fixer);
						if (result !== false && !fixer.isEmpty) {
							fix = { mutation: fixer.toMutation(node), message: 'Apply the suggested fix', kind: config.fixKind };
						}
					}
					registerDiagnostic(d.node, config.severity, message, fix);
				},
			};
			// Upstream gates every listener on canReportErrors; it's per-file here.
			if (!active) return;
			visitor = spec.create(context);
			if (visitor && spec.visit.some((k) => k === 'JS_MODULE' || k === 'JS_SCRIPT')) visitor(node);
			return;
		}
		if (active && visitor) visitor(node);
	};

	const kinds = [...new Set<NodeKind>(['JS_MODULE', 'JS_SCRIPT', ...spec.visit])];
	const query = (ast as any)(...kinds, { semantic: true });
	return defineRule({ query, run }) as Rule<Node, SemanticRuleContext>;
}
