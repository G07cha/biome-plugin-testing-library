import { type AnyNode, type Node, unquote } from '../cst/nav';
import { nodeKinds } from '../runtime/api';
import { defineTestingLibraryRule } from '../runtime/define';

const FILENAME_PLACEHOLDER = '{fileName}';
const JSX_ATTRIBUTE = nodeKinds('JSX_ATTRIBUTE');
const JSX_STRING = nodeKinds('JSX_STRING');

type Options = [
	{
		testIdPattern: string;
		testIdAttribute?: string | string[];
		customMessage?: string;
	},
];

// Common XHTML entities; ESTree decodes entities in JSX attribute string values.
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

/** ESTree `Literal.value` of a JSX attribute string (entities decoded). */
function jsxStringValue(raw: string): string {
	return unquote(raw).replace(/&(?:#\d+|#x[\da-fA-F]+|[0-9a-zA-Z]+);/g, (entity) => {
		const item = entity.slice(1, -1);
		if (item[0] === '#') {
			const code = item[1] === 'x' ? Number.parseInt(item.slice(2), 16) : Number.parseInt(item.slice(1), 10);
			return code > 0x10ffff ? entity : String.fromCodePoint(code);
		}
		return Object.hasOwn(ENTITIES, item) ? (ENTITIES[item] as string) : entity;
	});
}

/** Upstream `getFileNameData`: the file name without extensions (`index` → parent directory). */
function fileNameOf(filePath: string): string | undefined {
	const splitPath = filePath.replace(/\\/g, '/').split('/');
	const fileNameWithExtension = splitPath.pop() ?? '';
	if (fileNameWithExtension.includes('[') || fileNameWithExtension.includes(']')) return undefined;
	const parent = splitPath.pop();
	const fileName = fileNameWithExtension.split('.').shift();
	return fileName === 'index' ? parent : fileName;
}

export default defineTestingLibraryRule({
	name: 'consistent-data-testid',
	biomeName: 'consistentDataTestid',
	description: 'Ensures consistent usage of `data-testid`',
	notes: [
		'Attribute values are checked after decoding numeric and common named HTML entities (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`, `&nbsp;`), like ESTree `Literal.value`; other named entities are kept as written.',
	],
	recommended: {
		dom: false,
		angular: false,
		react: false,
		vue: false,
		svelte: false,
		marko: false,
	},
	messages: {
		consistentDataTestId: '`{{attr}}` "{{value}}" should match `{{regex}}`',
		consistentDataTestIdCustomMessage: '`{{message}}`',
	},
	schema: [
		{
			type: 'object',
			default: {},
			additionalProperties: false,
			required: ['testIdPattern'],
			properties: {
				testIdPattern: {
					type: 'string',
				},
				testIdAttribute: {
					default: 'data-testid',
					oneOf: [
						{
							type: 'string',
						},
						{
							type: 'array',
							items: {
								type: 'string',
							},
						},
					],
				},
				customMessage: {
					type: 'string',
				},
			},
		},
	],
	defaultOptions: [
		{
			testIdPattern: '',
			testIdAttribute: 'data-testid',
		},
	] as Options,
	skipRuleReportingCheck: true,
	// ESTree `JSXIdentifier` directly under a `JSXAttribute` (not a namespaced name).
	visit: ['JSX_NAME'],
	create: ({ options: [options], filePath, report }) => {
		const { testIdPattern, testIdAttribute: attr, customMessage } = options;
		const isTestIdAttribute = (name: string) =>
			typeof attr === 'string' ? attr === name : (attr?.includes(name) ?? false);
		let regex: RegExp | undefined;

		return (name) => {
			const attribute = name.parent;
			if (!attribute || !JSX_ATTRIBUTE.has(attribute)) return;
			const value = (attribute as AnyNode).initializer?.value as Node | undefined;
			if (!value || !JSX_STRING.has(value)) return;
			const attrName = name.text;
			if (!isTestIdAttribute(attrName)) return;
			const text = jsxStringValue(value.text);
			regex ??= new RegExp(testIdPattern.replace(FILENAME_PLACEHOLDER, fileNameOf(filePath) ?? ''));
			if (!text || regex.test(text)) return;
			report({
				node: name,
				messageId: customMessage === undefined ? 'consistentDataTestId' : 'consistentDataTestIdCustomMessage',
				data: { attr: attrName, value: text, regex, message: customMessage },
			});
		};
	},
});
