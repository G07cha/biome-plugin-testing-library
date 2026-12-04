export const SETTING_OPTION_OFF = 'off';

/** Shared settings, same keys and semantics as upstream's ESLint `settings`. */
export interface TestingLibrarySettings {
	'testing-library/utils-module'?: string;
	'testing-library/custom-renders'?: string[] | typeof SETTING_OPTION_OFF;
	'testing-library/custom-queries'?: string[] | typeof SETTING_OPTION_OFF;
}

export const SETTING_KEYS = [
	'testing-library/utils-module',
	'testing-library/custom-renders',
	'testing-library/custom-queries',
] as const;

/** Validates shared settings at load time; throws with a readable message. */
export function validateSettings(settings: unknown): TestingLibrarySettings {
	if (settings === undefined || settings === null) return {};
	if (typeof settings !== 'object' || Array.isArray(settings)) {
		throw new TypeError('testing-library: `settings` must be an object');
	}
	const out: TestingLibrarySettings = {};
	for (const [key, value] of Object.entries(settings as Record<string, unknown>)) {
		if (!(SETTING_KEYS as readonly string[]).includes(key)) continue; // unrelated settings are ignored, like ESLint
		if (key === 'testing-library/utils-module') {
			if (value === undefined) continue;
			if (typeof value !== 'string') throw new TypeError(`testing-library: setting "${key}" must be a string`);
			out[key] = value;
		} else {
			if (value === undefined) continue;
			const ok = value === SETTING_OPTION_OFF || (Array.isArray(value) && value.every((v) => typeof v === 'string'));
			if (!ok) throw new TypeError(`testing-library: setting "${key}" must be "off" or an array of strings`);
			(out as Record<string, unknown>)[key] = value;
		}
	}
	return out;
}
