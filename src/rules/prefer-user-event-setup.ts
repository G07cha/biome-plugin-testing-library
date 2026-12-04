import { STATIC_MEMBER } from '../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	memberObject,
	type Node,
	staticMemberName,
	unwrapExpression,
	unwrapParens,
} from '../cst/nav';
import { defineTestingLibraryRule } from '../runtime/define';
import { origin } from '../semantic/origin';
import { USER_EVENT_MODULE, USER_EVENT_NAME } from '../testing-library/constants';

const SETUP_METHOD_NAME = 'setup';

export default defineTestingLibraryRule({
	name: 'prefer-user-event-setup',
	biomeName: 'preferUserEventSetup',
	description: 'Suggest using userEvent with setup() instead of direct methods',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	notes: [
		'The `userEvent` object is resolved through its binding to the `@testing-library/user-event` default import or its named `userEvent` export: renamed named imports (`import { userEvent as ue }`) and TS-wrapped objects (`(userEvent as any).click()`) are reported, shadowing locals are not. As upstream, `require()` is not tracked.',
		'A local variable named `userEvent` (for example `let userEvent = userEventLib.setup()`) is not the import, so calls on it are not reported; upstream matches the name and reports them.',
	],
	messages: {
		preferUserEventSetup:
			'Prefer using userEvent with setup() instead of direct {{method}}() call. Use: const user = userEvent.setup(); await user.{{method}}(...)',
	},
	schema: [],
	defaultOptions: [],
	visit: ['JS_CALL_EXPRESSION'],
	triggers: () => ['userEvent', 'user-event'],
	create: ({ model, report }) => {
		/**
		 * Whether `ident` is bound to the user-event default import or its named
		 * `userEvent` export. Upstream tracks the imported name and matches by
		 * name; resolving the binding also ignores shadowing locals and
		 * `userEvent.setup()` instances (which are never the import itself).
		 */
		const isUserEventImport = (ident: Node) => {
			const o = origin(model, ident);
			if (!o || o === 'local' || o.typeOnly || o.source !== USER_EVENT_MODULE) return false;
			return o.kind === 'default' || (o.kind === 'named' && o.imported === USER_EVENT_NAME);
		};

		return (call) => {
			const callee = unwrapParens((call as AnyNode).callee as Node | undefined);
			if (!callee || !STATIC_MEMBER.has(callee)) return;
			const method = staticMemberName(callee);
			if (!method || method === SETUP_METHOD_NAME || method === USER_EVENT_NAME) return;
			const objectId = asIdentifier(unwrapExpression(memberObject(callee)));
			if (!objectId || !isUserEventImport(objectId)) return;
			report({ node: callee, messageId: 'preferUserEventSetup', data: { method } });
		};
	},
});
