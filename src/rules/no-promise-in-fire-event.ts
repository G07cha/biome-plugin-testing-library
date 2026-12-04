import { defineTestingLibraryRule } from '../runtime/define';

// TODO: implement (pending). Behavioural baseline: upstream src/rules/no-promise-in-fire-event.ts
export default defineTestingLibraryRule({
	name: 'no-promise-in-fire-event',
	biomeName: 'noPromiseInFireEvent',
	pending: true,
	description: 'Disallow the use of promises passed to a `fireEvent` method',
	recommended: {
		dom: 'error',
		angular: 'error',
		react: 'error',
		vue: 'error',
		svelte: 'error',
		marko: 'error',
	},
	messages: {
		noPromiseInFireEvent: "A promise shouldn't be passed to a `fireEvent` method, instead pass the DOM element",
	},
	schema: [],
	defaultOptions: [],
	visit: [],
	create: () => undefined,
});
