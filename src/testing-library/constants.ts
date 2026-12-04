// Domain data copied from upstream `src/utils/index.ts` (behavioural baseline 6f5c603).

export const combineQueries = (variants: readonly string[], methods: readonly string[]): string[] => {
	const combined: string[] = [];
	for (const variant of variants) {
		const prefix = variant.replace('By', '');
		for (const method of methods) combined.push(`${prefix}${method}`);
	}
	return combined;
};

export const LIBRARY_MODULES = [
	'@testing-library/dom',
	'@testing-library/angular',
	'@testing-library/react',
	'@testing-library/preact',
	'@testing-library/vue',
	'@testing-library/svelte',
	'@marko/testing-library',
] as const;

export const USER_EVENT_MODULE = '@testing-library/user-event';
export const REACT_DOM_TEST_UTILS_PACKAGE = 'react-dom/test-utils';

export const OLD_LIBRARY_MODULES = ['dom-testing-library', 'vue-testing-library', 'react-testing-library'] as const;

export const SYNC_QUERIES_VARIANTS = ['getBy', 'getAllBy', 'queryBy', 'queryAllBy'] as const;
export const ASYNC_QUERIES_VARIANTS = ['findBy', 'findAllBy'] as const;
export const ALL_QUERIES_VARIANTS = [...SYNC_QUERIES_VARIANTS, ...ASYNC_QUERIES_VARIANTS] as const;

export const ALL_QUERIES_METHODS = [
	'ByLabelText',
	'ByPlaceholderText',
	'ByText',
	'ByAltText',
	'ByTitle',
	'ByDisplayValue',
	'ByRole',
	'ByTestId',
] as const;

export const SYNC_QUERIES_COMBINATIONS = combineQueries(SYNC_QUERIES_VARIANTS, ALL_QUERIES_METHODS);
export const ASYNC_QUERIES_COMBINATIONS = combineQueries(ASYNC_QUERIES_VARIANTS, ALL_QUERIES_METHODS);
export const ALL_QUERIES_COMBINATIONS: readonly string[] = [
	...SYNC_QUERIES_COMBINATIONS,
	...ASYNC_QUERIES_COMBINATIONS,
];

export const ASYNC_UTILS = ['waitFor', 'waitForElementToBeRemoved'] as const;

export const DEBUG_UTILS = [
	'debug',
	'logTestingPlaygroundURL',
	'prettyDOM',
	'logRoles',
	'logDOM',
	'prettyFormat',
] as const;

export const EVENTS_SIMULATORS = ['fireEvent', 'userEvent'] as const;

export const TESTING_FRAMEWORK_SETUP_HOOKS = ['beforeEach', 'beforeAll'] as const;

export const PROPERTIES_RETURNING_NODES = [
	'activeElement',
	'children',
	'childElementCount',
	'firstChild',
	'firstElementChild',
	'fullscreenElement',
	'lastChild',
	'lastElementChild',
	'nextElementSibling',
	'nextSibling',
	'parentElement',
	'parentNode',
	'pointerLockElement',
	'previousElementSibling',
	'previousSibling',
	'rootNode',
	'scripts',
] as const;

export const METHODS_RETURNING_NODES = [
	'closest',
	'getElementById',
	'getElementsByClassName',
	'getElementsByName',
	'getElementsByTagName',
	'getElementsByTagNameNS',
	'querySelector',
	'querySelectorAll',
] as const;

export const EVENT_HANDLER_METHODS = ['click', 'select', 'submit'] as const;

export const USER_EVENT_METHODS = [
	'clear',
	'click',
	'copy',
	'cut',
	'dblClick',
	'deselectOptions',
	'hover',
	'keyboard',
	'pointer',
	'paste',
	'selectOptions',
	'tripleClick',
	'type',
	'unhover',
	'upload',
	'tab',
] as const;

export const ALL_RETURNING_NODES = [...PROPERTIES_RETURNING_NODES, ...METHODS_RETURNING_NODES] as const;

export const PRESENCE_MATCHERS = ['toBeOnTheScreen', 'toBeInTheDocument', 'toBeTruthy', 'toBeDefined'] as const;
export const ABSENCE_MATCHERS = ['toBeNull', 'toBeFalsy'] as const;

export const FIRE_EVENT_NAME = 'fireEvent';
export const CREATE_EVENT_NAME = 'createEvent';
export const USER_EVENT_NAME = 'userEvent';
export const RENDER_NAME = 'render';

export const isOfficialTestingLibraryModule = (source: string): boolean =>
	(OLD_LIBRARY_MODULES as readonly string[]).includes(source) ||
	(LIBRARY_MODULES as readonly string[]).includes(source) ||
	source === USER_EVENT_MODULE;

export const isCustomTestingLibraryModule = (source: string, customModuleSetting: unknown): boolean =>
	typeof customModuleSetting === 'string' && source.endsWith(customModuleSetting);

export const isTestingLibraryModule = (source: string, customModuleSetting?: unknown): boolean =>
	isOfficialTestingLibraryModule(source) || isCustomTestingLibraryModule(source, customModuleSetting);
