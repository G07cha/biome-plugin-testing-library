import { CALL, COMPUTED_MEMBER, STATIC_MEMBER } from '../cst/kinds';
import { asIdentifier, callee, identName, type Node } from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import { ALL_QUERIES_VARIANTS } from '../testing-library/constants';

const QUERIES_REGEX = new RegExp(`^(${ALL_QUERIES_VARIANTS.join('|')})TestId$`);

/** Name matched by upstream's `callee.name` / `callee.property.name` selectors. */
function calleeName(call: Node): string | undefined {
	const c = callee(call);
	if (!c) return undefined;
	const id = asIdentifier(c);
	if (id) return identName(id);
	if (STATIC_MEMBER.has(c)) {
		const m = c.member;
		// `JS_NAME` or `JS_PRIVATE_NAME` (ESTree PrivateIdentifier has a `name` too)
		return m ? m.text.replace(/^#/, '') : undefined;
	}
	if (COMPUTED_MEMBER.has(c)) {
		const prop = asIdentifier(c.member);
		return prop ? identName(prop) : undefined;
	}
	return undefined;
}

export default defineTestingLibraryRule({
	name: 'no-test-id-queries',
	biomeName: 'noTestIdQueries',
	description: 'Ensure no `data-testid` queries are used',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	messages: {
		noTestIdQueries: 'Using `data-testid` queries is not recommended. Use a more descriptive query instead.',
	},
	schema: [],
	defaultOptions: [],
	visit: ['JS_CALL_EXPRESSION'],
	create:
		({ report }) =>
		(call) => {
			if (!CALL.has(call)) return;
			const name = calleeName(call);
			if (name === undefined || !QUERIES_REGEX.test(name)) return;
			report({ node: call, messageId: 'noTestIdQueries' });
		},
});
