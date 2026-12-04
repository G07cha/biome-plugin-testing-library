// Probe rule for helper tests inside Biome (§7.5): reports helper results on every call
// expression as a diagnostic message. Internal: not exported or documented.
import { CALL } from '../../cst/kinds';
import {
	callArgs,
	callee,
	deepestIdentifier,
	enclosingFunction,
	esParent,
	functionReturnedExpression,
	identName,
	indentationOf,
	isAsyncFunction,
	isWithin,
	type Node,
	propertyIdentifier,
	referenceNode,
	sameNode,
	stringValue,
	textRange,
} from '../../cst/nav';
import { defineTestingLibraryRule } from '../../runtime/define';
import { origin } from '../../semantic/origin';

export default defineTestingLibraryRule({
	name: 'cst-probe',
	biomeName: 'cstProbe',
	internal: true,
	description: 'Reports CST helper results (tests only)',
	recommended: { dom: false, angular: false, react: false, vue: false, svelte: false, marko: false },
	messages: { probe: '{{ result }}' },
	schema: [],
	defaultOptions: [],
	skipRuleReportingCheck: true,
	fixable: true,
	visit: ['JS_CALL_EXPRESSION'],
	create:
		({ report, model, root }) =>
		(call) => {
			const name = callee(call)?.text;
			const deepest = deepestIdentifier(call);
			const parts: string[] = [];
			switch (name) {
				case 'probeChain': {
					const arg = callArgs(call)[0];
					const d = deepestIdentifier(arg);
					const r = propertyIdentifier(arg);
					parts.push(`deepest=${d ? identName(d) : '-'}`, `root=${r ? identName(r) : '-'}`);
					if (d) parts.push(`reference=${referenceNode(d).kind}`);
					break;
				}
				case 'probeParent':
					parts.push(`parent=${esParent(callArgs(call)[0] as Node)?.kind ?? '-'}`);
					break;
				case 'probeString':
					parts.push(`string=${JSON.stringify(stringValue(callArgs(call)[0]) ?? null)}`);
					break;
				case 'probeOrigin': {
					const id = propertyIdentifier(callArgs(call)[0]);
					const o = origin(model, id);
					parts.push(
						`origin=${o === undefined ? 'global' : o === 'local' ? 'local' : `${o.kind}:${o.source}:${o.imported}:${o.local}`}`,
					);
					break;
				}
				case 'probeRange': {
					const arg = callArgs(call)[0] as Node;
					const r = textRange(arg);
					parts.push(
						`range=${r.start}-${r.end}`,
						`text=${JSON.stringify(root.text.slice(r.start - textRange(root).start, r.end - textRange(root).start))}`,
					);
					parts.push(
						`self=${sameNode(arg, callArgs(call)[0])}`,
						`within=${isWithin(arg, call)}`,
						`outside=${isWithin(call, arg)}`,
					);
					break;
				}
				case 'probeFunction': {
					const fn = enclosingFunction(call);
					parts.push(`fn=${fn?.kind ?? '-'}`, `async=${fn ? isAsyncFunction(fn) : '-'}`);
					const returned = fn ? functionReturnedExpression(fn) : undefined;
					parts.push(`returns=${returned?.text ?? '-'}`, `indent=${JSON.stringify(indentationOf(call))}`);
					break;
				}
				case 'probeFix': {
					const arg = callArgs(call)[0] as Node;
					if (esParent(call)?.kind === 'JS_AWAIT_EXPRESSION') return;
					report({
						node: call,
						messageId: 'probe',
						data: { result: 'fix' },
						fix: (fixer) => fixer.insertTextBefore(call, 'await ').replaceText(arg, 'replaced'),
					});
					return;
				}
				default:
					return;
			}
			if (!CALL.has(call) || !deepest) return;
			report({ node: call, messageId: 'probe', data: { result: parts.join(' ') } });
		},
});
