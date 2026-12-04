import { describe, expect, it } from 'vitest';
import { RULES } from '../../src/rules/index.ts';
import { mayTrigger } from '../../src/runtime/define.ts';
import { renderTriggers } from '../../src/testing-library/triggers.ts';

describe('source-text triggers', () => {
	it('runs rules without triggers on every file', () => {
		expect(mayTrigger('anything', undefined)).toBe(true);
	});

	it('matches strings and patterns', () => {
		expect(mayTrigger('await waitFor(() => {})', ['waitFor'])).toBe(true);
		expect(mayTrigger('screen.getByRole("x")', ['waitFor'])).toBe(false);
		expect(mayTrigger('customRender(<App />)', [/render/i])).toBe(true);
		expect(mayTrigger('anything', [])).toBe(false);
	});

	it('runs on files with escapes that can spell a name', () => {
		for (const text of ['wait\\u0046or()', "x['wait\\x46or']()", "x['wait\\\nFor']()", "x['wait\\\r\nFor']()"]) {
			expect(mayTrigger(text, ['waitFor'])).toBe(true);
		}
	});

	it('includes configured custom renders', () => {
		const triggers = renderTriggers({ 'testing-library/custom-renders': ['mountApp'] });
		expect(mayTrigger('mountApp()', triggers)).toBe(true);
		expect(mayTrigger('mount()', renderTriggers({}))).toBe(false);
		expect(mayTrigger('renderWithProviders()', renderTriggers({}))).toBe(true);
	});

	it('no-debugging-utils triggers follow the enabled utils', () => {
		const rule = RULES.find((r) => r.name === 'no-debugging-utils')!;
		const triggers = rule.triggers!({
			options: [{ utilsToCheckFor: { debug: true, prettyDOM: false } }],
			settings: {},
		});
		expect(triggers).toEqual(['debug']);
	});
});
