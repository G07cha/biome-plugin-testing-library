// Dumps upstream rule metadata (run with upstream's jiti): name, docs, messages, schema, defaults.
import plugin from '../../../eslint-plugin-testing-library/src/index';

const out: Record<string, unknown> = {};
for (const [name, rule] of Object.entries((plugin as any).rules)) {
	const r = rule as any;
	out[name] = {
		description: r.meta.docs.description,
		recommendedConfig: r.meta.docs.recommendedConfig,
		messages: r.meta.messages,
		schema: r.meta.schema,
		fixable: !!r.meta.fixable,
		defaultOptions: r.defaultOptions,
		type: r.meta.type,
	};
}
console.log(JSON.stringify(out, null, 1));
