import rule from '../../src/rules/consistent-data-testid.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const pattern = { testIdPattern: '^[a-z]+(-[a-z]+)*$' };

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{ name: 'matching value', code: '<div data-testid="foo-bar" />;', options: [pattern] },
		{ name: 'expression container is not a Literal', code: '<div data-testid={"Foo"} />;', options: [pattern] },
		{ name: 'namespaced attribute name', code: '<div data:testid="Foo" />;', options: [pattern] },
		{ name: 'empty value', code: '<div data-testid="" />;', options: [pattern] },
		{
			name: 'no Testing Library import needed, other attribute',
			code: 'const { x } = require(\'y\');\n<div id="Foo" />;',
			options: [pattern],
		},
		{
			name: '{fileName} placeholder from an index file',
			code: '<div data-testid="Parent__x" />;',
			options: [{ testIdPattern: '^{fileName}__[a-z]+$' }],
			filename: 'src/Parent/index.tsx',
		},
	],
	invalid: [
		{
			name: 'numeric and named HTML entities in the value are decoded like ESTree (unknown or out-of-range ones kept)',
			code: 'const a = <div data-testid="a&#65;b" />;\nconst b = <div data-testid="a&#x42;b" />;\nconst c = <div data-testid="a&#x110000;b" />;\nconst d = <div data-testid="a&foo;b" />;\nconst e = <div data-testid="a&amp;b" />;',
			options: [{ testIdPattern: '^[a-z]+$' }],
			errors: ['aAb', 'aBb', 'a&#x110000;b', 'a&foo;b', 'a&b'].map((value, i) => ({
				messageId: 'consistentDataTestId',
				data: { attr: 'data-testid', value, regex: '/^[a-z]+$/' },
				line: i + 1,
				column: 16,
				endLine: i + 1,
				endColumn: 27,
			})),
		},
		{
			name: 'JSX entities are decoded like ESTree Literal.value',
			code: '<div data-testid="foo&amp;bar" />;',
			options: [pattern],
			errors: [
				{
					messageId: 'consistentDataTestId',
					data: { attr: 'data-testid', value: 'foo&bar', regex: '/^[a-z]+(-[a-z]+)*$/' },
					line: 1,
					column: 6,
					endLine: 1,
					endColumn: 17,
				},
			],
		},
		{
			name: 'multiple attributes, comments and custom message',
			code: '<div\n  // id\n  data-test-id="Bad"\n  data-testid="ok"\n/>;',
			options: [{ ...pattern, testIdAttribute: ['data-testid', 'data-test-id'], customMessage: 'kebab please' }],
			errors: [
				{
					messageId: 'consistentDataTestIdCustomMessage',
					data: { message: 'kebab please' },
					line: 3,
					column: 3,
					endLine: 3,
					endColumn: 15,
				},
			],
		},
		{
			name: 'single-quoted value inside a script (require)',
			code: "const React = require('react');\nconst el = <span data-testid='Nope'>x</span>;",
			options: [pattern],
			errors: [
				{
					messageId: 'consistentDataTestId',
					data: { attr: 'data-testid', value: 'Nope', regex: '/^[a-z]+(-[a-z]+)*$/' },
					line: 2,
					column: 18,
					endLine: 2,
					endColumn: 29,
				},
			],
		},
	],
});
