import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/prefer-user-event-setup.ts
export default defineTestingLibraryRule({
	name: 'prefer-user-event-setup',
	biomeName: 'preferUserEventSetup',
	pending: true,
	description: 'Suggest using userEvent with setup() instead of direct methods',
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	messages: {
		preferUserEventSetup:
			'Prefer using userEvent with setup() instead of direct {{method}}() call. Use: const user = userEvent.setup(); await user.{{method}}(...)',
	},
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
