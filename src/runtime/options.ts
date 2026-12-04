/** JSON-schema subset used by upstream rule schemas. */
export interface Schema {
	type?: string | string[];
	enum?: readonly unknown[];
	properties?: Record<string, Schema>;
	additionalProperties?: boolean | Schema;
	items?: Schema;
	minItems?: number;
	required?: readonly string[];
	oneOf?: readonly Schema[];
	default?: unknown;
	description?: string;
}

function typeOf(value: unknown): string {
	if (Array.isArray(value)) return 'array';
	if (value === null) return 'null';
	if (typeof value === 'number' && Number.isInteger(value)) return 'integer';
	return typeof value;
}

/** Returns a list of validation errors (empty when valid). */
export function validate(value: unknown, schema: Schema, path = 'options'): string[] {
	const errors: string[] = [];
	if (schema.oneOf) {
		const matching = schema.oneOf.filter((s) => validate(value, s, path).length === 0);
		if (matching.length !== 1) errors.push(`${path} must match exactly one schema in oneOf`);
		return errors;
	}
	if (schema.type) {
		const types = Array.isArray(schema.type) ? schema.type : [schema.type];
		const actual = typeOf(value);
		const ok = types.some((t) => t === actual || (t === 'number' && actual === 'integer'));
		if (!ok) {
			errors.push(`${path} must be ${types.join(' | ')}`);
			return errors;
		}
	}
	if (schema.enum && !schema.enum.includes(value)) {
		errors.push(`${path} must be one of ${schema.enum.map((v) => JSON.stringify(v)).join(', ')}`);
	}
	if (Array.isArray(value)) {
		if (schema.minItems !== undefined && value.length < schema.minItems) {
			errors.push(`${path} must have at least ${schema.minItems} items`);
		}
		if (schema.items) {
			for (const [i, v] of value.entries()) errors.push(...validate(v, schema.items as Schema, `${path}[${i}]`));
		}
	} else if (value && typeof value === 'object') {
		const obj = value as Record<string, unknown>;
		for (const key of schema.required ?? []) {
			if (!(key in obj)) errors.push(`${path}.${key} is required`);
		}
		for (const [key, v] of Object.entries(obj)) {
			if (v === undefined) continue; // like ajv: an explicitly undefined property is absent
			const prop = schema.properties?.[key];
			if (prop) errors.push(...validate(v, prop, `${path}.${key}`));
			else if (schema.additionalProperties === false) errors.push(`${path}.${key} is not allowed`);
			else if (typeof schema.additionalProperties === 'object') {
				errors.push(...validate(v, schema.additionalProperties, `${path}.${key}`));
			}
		}
	}
	return errors;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
	return !!v && typeof v === 'object' && !Array.isArray(v);
}

function deepMerge(base: Record<string, unknown>, override: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = { ...base };
	for (const [k, v] of Object.entries(override)) {
		const b = out[k];
		out[k] = isPlainObject(b) && isPlainObject(v) ? deepMerge(b, v) : v;
	}
	return out;
}

/** typescript-eslint `applyDefault`: deep-merges user options over defaults, per position. */
export function applyDefault<O extends readonly unknown[]>(defaults: O, user: readonly unknown[] | undefined): O {
	const out = JSON.parse(JSON.stringify(defaults ?? [])) as unknown[];
	if (!user) return out as unknown as O;
	user.forEach((opt, i) => {
		if (opt === undefined) return;
		const d = out[i];
		out[i] = isPlainObject(d) && isPlainObject(opt) ? deepMerge(d, opt) : opt;
	});
	return out as unknown as O;
}
