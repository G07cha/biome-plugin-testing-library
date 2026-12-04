import {
	ASSIGNMENT_EXPR,
	CALL,
	OBJECT_EXPR,
	PROPERTY_MEMBER,
	SHORTHAND_PROPERTY_MEMBER,
	VARIABLE_DECLARATOR,
} from '../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	callArgs,
	deepestIdentifier,
	identName,
	type Node,
	propertyIdentifier,
	textRange,
	unwrapParens,
} from '../cst/nav';
import { nodeKinds } from '../runtime/api';
import { defineTestingLibraryRule } from '../runtime/define';
import { bindingOf } from '../semantic/origin';
import { EVENT_TRIGGERS } from '../testing-library/triggers';

const USER_EVENT_ASYNC_EXCEPTIONS = ['type', 'keyboard'];
const FIRE_EVENT_OPTION = 'fire-event';
const USER_EVENT_OPTION = 'user-event';

const NUMBER_LITERAL = nodeKinds('JS_NUMBER_LITERAL_EXPRESSION');
/** ESTree `Literal` with a non-null `value` (strings, numbers, booleans, regexes, bigints). */
const NON_NULL_LITERAL = nodeKinds(
	'JS_STRING_LITERAL_EXPRESSION',
	'JS_NUMBER_LITERAL_EXPRESSION',
	'JS_BOOLEAN_LITERAL_EXPRESSION',
	'JS_REGEX_LITERAL_EXPRESSION',
	'JS_BIGINT_LITERAL_EXPRESSION',
);
/** Object members that are ESTree `Property` nodes with a key (methods and accessors included). */
const KEYED_PROPERTY = nodeKinds(
	'JS_PROPERTY_OBJECT_MEMBER',
	'JS_METHOD_OBJECT_MEMBER',
	'JS_GETTER_OBJECT_MEMBER',
	'JS_SETTER_OBJECT_MEMBER',
);

/** Whether `node` is a number literal holding an integer greater than zero. */
function isIntegerLiteralGTZero(node: Node | undefined): boolean {
	const n = unwrapParens(node);
	if (!n || !NUMBER_LITERAL.has(n)) return false;
	const value = Number(n.text.replace(/_/g, ''));
	return Number.isInteger(value) && value > 0;
}

/** Whether an object member is a `delay` property (`{ delay }`, `{ delay: … }`). */
function isDelayProperty(member: Node): boolean {
	if (SHORTHAND_PROPERTY_MEMBER.has(member)) {
		const name = (member as AnyNode).name as Node | undefined;
		return !!name && identName(name) === 'delay';
	}
	if (KEYED_PROPERTY.has(member)) {
		const key = (member as AnyNode).name as Node | undefined;
		const id = asIdentifier(key);
		return !!id && identName(id) === 'delay';
	}
	return false;
}

export default defineTestingLibraryRule({
	name: 'no-await-sync-events',
	biomeName: 'noAwaitSyncEvents',
	description: 'Disallow unnecessary `await` for sync events',
	recommended: {
		dom: [
			'error',
			{
				eventModules: ['fire-event'],
			},
		],
		angular: [
			'error',
			{
				eventModules: ['fire-event'],
			},
		],
		react: [
			'error',
			{
				eventModules: ['fire-event'],
			},
		],
		vue: false,
		svelte: false,
		marko: false,
	},
	notes: [
		'A `delay` given through a variable (`{ delay }` or `{ delay: ms }`) is resolved through the binding of that variable: its declaration and the assignments preceding the call decide whether the delay is greater than zero. Upstream instead tracks any variable named `delay` in traversal order, so unrelated declarations in between reset it.',
	],
	messages: {
		noAwaitSyncEvents: '`{{ name }}` is sync and does not need `await` operator',
	},
	schema: [
		{
			type: 'object',
			properties: {
				eventModules: {
					type: 'array',
					items: {
						type: 'string',
						enum: ['fire-event', 'user-event'],
					},
					minItems: 1,
					default: ['fire-event'],
				},
			},
			additionalProperties: false,
		},
	],
	defaultOptions: [
		{
			eventModules: ['fire-event'] as string[],
		},
	],
	visit: ['JS_AWAIT_EXPRESSION'],
	triggers: () => EVENT_TRIGGERS,
	create: ({ options, detector, model, report }) => {
		const eventModules = options[0]!.eventModules as readonly string[];

		/**
		 * Whether the variable `ident` holds an integer greater than zero at `call`:
		 * replays its declaration and the literal assignments that precede the call
		 * in source order (upstream tracks any `delay` name in traversal order).
		 */
		const isVariableGTZeroAt = (ident: Node, call: Node): boolean => {
			const binding = bindingOf(model, ident);
			if (!binding) return false;
			const writes: { start: number; value: Node | undefined; declaration: boolean }[] = [];
			const declarator = binding.syntax().parent;
			if (declarator && VARIABLE_DECLARATOR.has(declarator)) {
				const init = (declarator as AnyNode).initializer?.expression as Node | undefined;
				writes.push({ start: textRange(declarator).start, value: init, declaration: true });
			}
			for (const ref of binding.allWrites()) {
				const target = ref.syntax();
				const assignment = target.parent;
				if (!assignment || !ASSIGNMENT_EXPR.has(assignment)) continue;
				writes.push({
					start: textRange(assignment).start,
					value: (assignment as AnyNode).right as Node | undefined,
					declaration: false,
				});
			}
			const callStart = textRange(call).start;
			writes.sort((a, b) => a.start - b.start);
			let gtZero = false;
			for (const write of writes) {
				if (write.start >= callStart) break;
				if (write.declaration) {
					gtZero = isIntegerLiteralGTZero(write.value);
					continue;
				}
				const value = unwrapParens(write.value);
				if (value && NON_NULL_LITERAL.has(value)) gtZero = isIntegerLiteralGTZero(value);
			}
			return gtZero;
		};

		/** Whether the options object passes a `delay` greater than zero. */
		const hasDelayGTZero = (call: Node, lastArg: Node | undefined): boolean => {
			if (!lastArg || !OBJECT_EXPR.has(lastArg)) return false;
			const members = [...((lastArg as AnyNode).members as Iterable<Node>)];
			return members.filter(isDelayProperty).some((property) => {
				if (SHORTHAND_PROPERTY_MEMBER.has(property)) {
					return isVariableGTZeroAt((property as AnyNode).name as Node, call);
				}
				if (!PROPERTY_MEMBER.has(property)) return false;
				const value = unwrapParens((property as AnyNode).value as Node | undefined);
				if (isIntegerLiteralGTZero(value)) return true;
				const valueId = asIdentifier(value);
				return !!valueId && isVariableGTZeroAt(valueId, call);
			});
		};

		return (awaitExpression) => {
			const call = unwrapParens((awaitExpression as AnyNode).argument as Node | undefined);
			if (!call || !CALL.has(call)) return;
			const id = deepestIdentifier(call);
			if (!id) return;

			const isUserEventMethod = detector.isUserEventMethod(id);
			const isFireEventMethod = detector.isFireEventMethod(id);
			if (!isUserEventMethod && !isFireEventMethod) return;
			if (isFireEventMethod && !eventModules.includes(FIRE_EVENT_OPTION)) return;
			if (isUserEventMethod && !eventModules.includes(USER_EVENT_OPTION)) return;

			const name = identName(id);
			const args = callArgs(call);
			if (USER_EVENT_ASYNC_EXCEPTIONS.includes(name) && hasDelayGTZero(call, args[args.length - 1])) return;

			// a fireEvent/userEvent method is always called on an identifier (or is `fireEvent` itself)
			const root = propertyIdentifier(call)!;
			const fullName = `${identName(root)}.${name}`;
			report({ node: call, messageId: 'noAwaitSyncEvents', data: { name: fullName } });
		};
	},
});
