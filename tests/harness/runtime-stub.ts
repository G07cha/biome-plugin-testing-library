// Node-side stand-in for `@biomejs/runtime/plugin` (which throws outside Biome),
// so pure modules (options, settings, factory configuration) can be unit-tested.
type El = { kind: string } | undefined;
const kindSet = (kinds: string[]) => ({
	has: (el: El) => !!el && kinds.includes(el.kind),
	union: (other: { kinds: string[] }) => kindSet([...kinds, ...other.kinds]),
	kinds,
});
export const nodeKinds = (...kinds: string[]) => kindSet(kinds);
export const tokenKinds = (...kinds: string[]) => kindSet(kinds);
export const ast = (...args: unknown[]) => ({ type: 'ast', kinds: args.filter((a) => typeof a === 'string') });
export const grit = (pattern: string) => ({ type: 'grit', pattern });
export const defineRule = <T>(rule: T): T => rule;
export const registerDiagnostic = () => {
	throw new Error('registerDiagnostic is only available inside Biome');
};
export const createMutation = () => {
	throw new Error('createMutation is only available inside Biome');
};
export const factory = { token: (kind: string, text?: string) => ({ kind, text }) };
