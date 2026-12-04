// Probe rule for helper tests inside Biome (§7.5): reports helper results on every call
// expression as a diagnostic message. Internal: not exported or documented.
import { MEMBER, OBJECT_EXPR, VARIABLE_DECLARATOR } from '../../cst/kinds';
import {
	type AnyNode,
	asIdentifier,
	bodyStatements,
	callArgs,
	callee,
	deepestIdentifier,
	enclosingFunction,
	esParent,
	firstToken,
	functionReturnedExpression,
	identName,
	indentationOf,
	isAsyncFunction,
	isWithin,
	lastToken,
	memberProperty,
	memberPropertyName,
	type Node,
	propertyIdentifier,
	referenceNode,
	sameNode,
	staticMemberName,
	stringValue,
	type Token,
	textRange,
	unwrapParens,
} from '../../cst/nav';
import { Fixer } from '../../fix/fixer';
import { defineTestingLibraryRule } from '../../runtime/define';
import { origin } from '../../semantic/origin';

type FixerScenario = (f: Fixer, args: Node[]) => void;

const tok = (n: Node | undefined) => firstToken(n as Node) as Token;

/** `probeFixer('<scenario>', ...args)`: fixer operations, applied or reported as a conflict. */
const FIXER_SCENARIOS: Record<string, FixerScenario> = {
	insertTwice: (f, [t]) => f.insertTextBefore(t as Node, 'a').insertTextBefore(t as Node, 'b'),
	replaceToken: (f, [t]) => f.replaceText(tok(t), 'replaced'),
	tokenTwice: (f, [t]) => f.replaceText(tok(t), 'a').replaceText(tok(t), 'b'),
	nodeTwice: (f, [t]) => f.replaceText(t as Node, 'a').replaceText(t as Node, 'b'),
	overlap: (f, [t]) => f.insertTextAfter(t as Node, '!').replaceText(t as Node, 'x'),
	replaceAppend: (f, [t]) => f.replaceText(t as Node, 'x').insertTextAfter(t as Node, '!'),
	removeTokenTwice: (f, [t]) => f.removeToken(tok(t)).removeToken(tok(t)),
	removeTrivia: (f, [t]) => f.removeToken(lastToken(t as Node) as Token, { trivia: true }),
	remove: (f, [t, u]) => f.remove(tok(t)).remove(u as Node),
	removeOverlap: (f, [t]) => f.removeNode(t as Node).removeNode(t as Node),
	removeDisjoint: (f, [t, u]) => f.removeNode((u as AnyNode).elements[0]).removeNode((t as AnyNode).elements[0]),
	editInRemoved: (f, [t]) => f.removeNode(t as Node).insertTextBefore(t as Node, 'x'),
};

const errorText = (run: () => unknown): string => {
	try {
		run();
		return 'ok';
	} catch (e) {
		return (e as Error).message;
	}
};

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
		({ report, model, root, detector }) =>
		(call) => {
			const name = callee(call)?.text;
			const parts: string[] = [];
			const args = callArgs(call);
			const arg = args[0];
			switch (name) {
				case 'probeChain': {
					const d = deepestIdentifier(arg);
					const r = propertyIdentifier(arg);
					parts.push(`deepest=${d ? identName(d) : '-'}`, `root=${r ? identName(r) : '-'}`);
					if (d) parts.push(`reference=${referenceNode(d).kind}`);
					break;
				}
				case 'probeParent':
					parts.push(`parent=${esParent(arg as Node)?.kind}`);
					break;
				case 'probeString':
					parts.push(`string=${JSON.stringify(stringValue(arg) ?? null)}`);
					break;
				case 'probeIdent': {
					// the argument, or the name of the first member of an object argument
					const target = (OBJECT_EXPR.has(arg as Node) ? (arg as AnyNode).members[0].name : arg) as Node;
					const id = asIdentifier(target);
					parts.push(`identifier=${id ? identName(id) : '-'}`, `name=${identName(target)}`);
					break;
				}
				case 'probeMember':
					parts.push(
						`property=${memberProperty(arg as Node)?.kind}`,
						`name=${memberPropertyName(arg as Node)}`,
						`static=${staticMemberName(arg)}`,
						`args=${callArgs(arg as Node).length}`,
					);
					break;
				case 'probeOrigin': {
					const o = origin(model, propertyIdentifier(arg));
					parts.push(
						`origin=${o === undefined ? 'global' : o === 'local' ? 'local' : `${o.kind}:${o.source}:${o.imported}:${o.local}`}`,
					);
					break;
				}
				case 'probeRange': {
					const r = textRange(arg as Node);
					const rootStart = textRange(root).start;
					parts.push(
						`range=${r.start}-${r.end}`,
						`text=${JSON.stringify(root.text.slice(r.start - rootStart, r.end - rootStart))}`,
						`self=${sameNode(arg, callArgs(call)[0])}`,
						`within=${isWithin(arg as Node, call)}`,
						`outside=${isWithin(call, arg as Node)}`,
					);
					break;
				}
				case 'probeSame':
					parts.push(`same=${sameNode(arg, args[1])}`);
					break;
				case 'probeFunction': {
					const fn = enclosingFunction(call);
					const returned = fn ? functionReturnedExpression(fn) : undefined;
					parts.push(
						`fn=${fn?.kind ?? '-'}`,
						`async=${fn ? isAsyncFunction(fn) : '-'}`,
						`returns=${returned?.text ?? '-'}`,
						`statements=${bodyStatements(fn).length}`,
						`indent=${JSON.stringify(indentationOf(call))}`,
					);
					break;
				}
				case 'probeDetector': {
					// the initializer of `const target = …` (not inside the probe call, whose
					// callee would become the chain root of the reference node)
					const declarator = root
						.descendants(VARIABLE_DECLARATOR)
						.find((d) => (d as AnyNode).id.text === 'target') as AnyNode;
					const target = unwrapParens(declarator.initializer.expression as Node);
					const id = deepestIdentifier(target);
					const members = [target, ...target.descendants(MEMBER)];
					const asserts = (is: (m: Node) => boolean) => members.filter(is).map((m) => m.text);
					parts.push(
						`createEvent=${detector.isCreateEventUtil(target)}`,
						`act=${!!id && detector.isActUtil(id)}`,
						`debug=${!!id && detector.isDebugUtil(id)}`,
						`presence=[${asserts((m) => detector.isPresenceAssert(m))}]`,
						`absence=[${asserts((m) => detector.isAbsenceAssert(m))}]`,
					);
					break;
				}
				case 'probeDeclarators':
					for (const d of root.descendants(VARIABLE_DECLARATOR)) {
						parts.push(`${(d as AnyNode).id.text}=${detector.isRenderVariableDeclarator(d)}`);
					}
					break;
				case 'probeFix': {
					if (esParent(call)?.kind === 'JS_AWAIT_EXPRESSION') return;
					report({
						node: call,
						messageId: 'probe',
						data: { result: 'fix' },
						fix: (fixer) => fixer.insertTextBefore(call, 'await ').replaceText(arg as Node, 'replaced'),
					});
					return;
				}
				case 'probeRemoveStatement':
					// a fix made only of node removals
					report({
						node: call,
						messageId: 'probe',
						data: { result: 'fix' },
						fix: (fixer) => fixer.removeNode(esParent(call) as Node),
					});
					return;
				case 'probeFixer': {
					// renaming the callee makes every applied fix idempotent
					const scenario = FIXER_SCENARIOS[stringValue(arg) as string] as FixerScenario;
					const apply = (f: Fixer) => {
						scenario(f, args.slice(1));
						return f.replaceText(tok(callee(call)), 'done');
					};
					const conflict = errorText(() => apply(new Fixer()).toMutation(root));
					if (conflict !== 'ok') {
						report({ node: call, messageId: 'probe', data: { result: `conflict=${conflict}` } });
						return;
					}
					report({ node: call, messageId: 'probe', data: { result: 'fix' }, fix: apply });
					return;
				}
				default:
					return;
			}
			report({ node: call, messageId: 'probe', data: { result: parts.join(' ') } });
		},
});
