import { FIRE_EVENT_NAME, USER_EVENT_NAME } from './constants';
import type { TestingLibrarySettings } from './settings';

// Source-text prefilters for `RuleSpec.triggers`. Every report depends on a
// name the detector matches on the identifier or on its original (imported)
// name, so that name is spelled somewhere in the file.

/** Queries match `^(get|query|find)(All)?By…` (custom queries included). */
export const QUERY_TRIGGERS = ['By'] as const;
/** `findBy…` / `findAllBy…` queries. */
export const FIND_QUERY_TRIGGERS = ['findBy', 'findAllBy'] as const;
/** `waitFor` / `waitForElementToBeRemoved`. */
export const ASYNC_UTIL_TRIGGERS = ['waitFor'] as const;
/** `fireEvent`, the user-event default import (module text) or the `userEvent` name. */
export const EVENT_TRIGGERS = [FIRE_EVENT_NAME, USER_EVENT_NAME, 'user-event'] as const;

/** Render utils: any name containing "render" (Aggressive Reporting) or a configured custom render. */
export function renderTriggers(settings: TestingLibrarySettings): readonly (string | RegExp)[] {
	const custom = settings['testing-library/custom-renders'];
	return [/render/i, ...(Array.isArray(custom) ? custom : [])];
}
