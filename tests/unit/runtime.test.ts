import { describe, expect, it } from 'vitest';
import { createRules, findRule, RULES } from '../../src/factory.ts';
import { applyDefault, validate } from '../../src/runtime/options.ts';
import { interpolate } from '../../src/runtime/report.ts';
import {
	isCustomTestingLibraryModule,
	isOfficialTestingLibraryModule,
	isTestingLibraryModule,
} from '../../src/testing-library/constants.ts';
import { validateSettings } from '../../src/testing-library/settings.ts';

describe('interpolate', () => {
	it('replaces {{ key }} like ESLint', () => {
		expect(interpolate('`{{ name }}` and {{other}}', { name: 'getBy', other: 1 })).toBe('`getBy` and 1');
	});
	it('leaves unknown placeholders', () => {
		expect(interpolate('{{ missing }}', {})).toBe('{{ missing }}');
	});
});

describe('options', () => {
	it('deep-merges defaults per position (typescript-eslint applyDefault)', () => {
		expect(applyDefault([{ a: 1, b: { c: 2 } }] as const, [{ b: { d: 3 } }])).toEqual([{ a: 1, b: { c: 2, d: 3 } }]);
		expect(applyDefault(['x'] as const, undefined)).toEqual(['x']);
		expect(applyDefault([] as const, ['react'])).toEqual(['react']);
	});
	it('validates the schema subset', () => {
		const schema = {
			type: 'object',
			properties: {
				eventModule: {
					oneOf: [
						{ type: 'string', enum: ['a', 'b'] },
						{ type: 'array', items: { type: 'string', enum: ['a', 'b'] } },
					],
				},
			},
			additionalProperties: false,
		};
		expect(validate({ eventModule: 'a' }, schema)).toEqual([]);
		expect(validate({ eventModule: ['a', 'b'] }, schema)).toEqual([]);
		expect(validate({ eventModule: 'c' }, schema)).not.toEqual([]);
		expect(validate({ nope: 1 }, schema)).toEqual(['options.nope is not allowed']);
		expect(validate([], { type: 'array', minItems: 1 })).toEqual(['options must have at least 1 items']);
		expect(validate({}, { type: 'object', required: ['x'] })).toEqual(['options.x is required']);
	});
});

describe('settings', () => {
	it('accepts upstream settings', () => {
		expect(
			validateSettings({
				'testing-library/utils-module': 'test-utils',
				'testing-library/custom-renders': 'off',
				'testing-library/custom-queries': ['ByIcon'],
				'other/setting': 1,
			}),
		).toEqual({
			'testing-library/utils-module': 'test-utils',
			'testing-library/custom-renders': 'off',
			'testing-library/custom-queries': ['ByIcon'],
		});
	});
	it('rejects invalid values', () => {
		expect(() => validateSettings({ 'testing-library/utils-module': 1 })).toThrow(/must be a string/);
		expect(() => validateSettings({ 'testing-library/custom-renders': 'on' })).toThrow(/"off" or an array/);
		expect(() => validateSettings([])).toThrow(/must be an object/);
	});
});

describe('module predicates', () => {
	it('matches official, old and custom modules', () => {
		expect(isOfficialTestingLibraryModule('@testing-library/react')).toBe(true);
		expect(isOfficialTestingLibraryModule('react-testing-library')).toBe(true);
		expect(isOfficialTestingLibraryModule('@testing-library/user-event')).toBe(true);
		expect(isOfficialTestingLibraryModule('react')).toBe(false);
		expect(isCustomTestingLibraryModule('../utils/test-utils', 'test-utils')).toBe(true);
		expect(isCustomTestingLibraryModule('test-utils', undefined)).toBe(false);
		expect(isTestingLibraryModule('~/test-utils', 'test-utils')).toBe(true);
	});
});

describe('factory', () => {
	it('finds rules by upstream and Biome name', () => {
		const spec = RULES[0];
		expect(spec).toBeDefined();
		expect(findRule(spec!.name)).toBe(spec);
		expect(findRule(spec!.biomeName)).toBe(spec);
		expect(findRule(`testing-library/${spec!.name}`)).toBe(spec);
	});
	it('configures rules from presets and rule entries', () => {
		const fromPreset = createRules({ preset: 'react' });
		for (const spec of RULES) expect(spec.biomeName in fromPreset).toBe(!spec.pending && !!spec.recommended.react);
		const off = createRules({ preset: 'react', rules: { 'no-await-sync-queries': 'off' } });
		expect('noAwaitSyncQueries' in off).toBe(false);
		const only = createRules({ rules: { noAwaitSyncQueries: 'warn' } });
		expect(Object.keys(only)).toEqual(['noAwaitSyncQueries']);
	});
	it('rejects unknown rules, presets, severities and invalid options', () => {
		expect(() => createRules({ rules: { 'no-such-rule': 'error' } })).toThrow(/unknown rule/);
		expect(() => createRules({ preset: 'nope' as never })).toThrow(/unknown preset/);
		expect(() => createRules({ rules: { 'no-await-sync-queries': 'loud' as never } })).toThrow(/invalid severity/);
		expect(() => createRules({ rules: { 'no-await-sync-queries': ['error', { x: 1 }] } })).toThrow(/at most 0/);
	});
});
