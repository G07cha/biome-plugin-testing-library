// CST helper tests inside Biome through the internal `cst-probe` rule (§7.5).
import probe from '../../src/rules/internal/cst-probe.ts';
import { BiomeRuleTester } from '../harness/vitest.ts';

const tester = new BiomeRuleTester(probe.name, probe.messages);
const at = (line: number, column: number, result: string) => ({ messageId: 'probe', data: { result }, line, column });

tester.run('chains', {
	invalid: [
		{
			code: "probeChain(rtl.within(x).getByRole('a'))",
			errors: [at(1, 1, 'deepest=getByRole root=rtl reference=JS_CALL_EXPRESSION')],
		},
		{
			code: 'probeChain(await screen.findByText(1))',
			errors: [at(1, 1, 'deepest=findByText root=screen reference=JS_CALL_EXPRESSION')],
		},
		{ code: 'probeChain(((foo)))', errors: [at(1, 1, 'deepest=foo root=foo reference=JS_CALL_EXPRESSION')] },
		{ code: 'probeChain(a?.b?.c())', errors: [at(1, 1, 'deepest=c root=a reference=JS_CALL_EXPRESSION')] },
		{ code: "probeChain(a['b'])", errors: [at(1, 1, 'deepest=- root=a')] },
	],
});

tester.run('ESTree parent', {
	invalid: [
		{ code: 'probeParent((x))', errors: [at(1, 1, 'parent=JS_CALL_EXPRESSION')] },
		{ code: 'probeParent(a)', errors: [at(1, 1, 'parent=JS_CALL_EXPRESSION')] },
	],
});

tester.run('literals', {
	invalid: [
		{ code: "probeString('a')", errors: [at(1, 1, 'string="a"')] },
		{ code: 'probeString(`b`)', errors: [at(1, 1, 'string="b"')] },
		{ code: 'probeString(`c${d}`)', errors: [at(1, 1, 'string=null')] },
		{ code: 'probeString(tag`e`)', errors: [at(1, 1, 'string=null')] },
		{ code: 'probeString(1)', errors: [at(1, 1, 'string=null')] },
	],
});

tester.run('origin (semantic bindings)', {
	invalid: [
		{
			code: "import { render as r } from '@testing-library/react';\nprobeOrigin(r);",
			errors: [at(2, 1, 'origin=named:@testing-library/react:render:r')],
		},
		{ code: "import * as rtl from 'x';\nprobeOrigin(rtl.render);", errors: [at(2, 1, 'origin=namespace:x:null:rtl')] },
		{ code: "import ue from 'x';\nprobeOrigin(ue);", errors: [at(2, 1, 'origin=default:x:null:ue')] },
		{ code: "const { a: b } = require('m');\nprobeOrigin(b);", errors: [at(2, 1, 'origin=requireProperty:m:a:b')] },
		{ code: "const m = require('m');\nprobeOrigin(m.x);", errors: [at(2, 1, 'origin=requireModule:m:null:m')] },
		{
			code: "async () => { const { a } = await import('m'); probeOrigin(a); }",
			errors: [at(1, 48, 'origin=requireProperty:m:a:a')],
		},
		{ code: 'const z = 1;\nprobeOrigin(z);', errors: [at(2, 1, 'origin=local')] },
		{ code: 'probeOrigin(hoisted);\nfunction hoisted() {}', errors: [at(1, 1, 'origin=local')] },
		{ code: 'probeOrigin(unknownGlobal);', errors: [at(1, 1, 'origin=global')] },
		{
			name: 'shadowed import',
			code: "import { render } from '@testing-library/react';\n() => { const render = 1; probeOrigin(render); }",
			errors: [at(2, 27, 'origin=local')],
		},
	],
});

tester.run('ranges and identity', {
	invalid: [
		{ code: 'probeRange(abc)', errors: [at(1, 1, 'range=11-14 text="abc" self=true within=true outside=false')] },
		{
			code: '// c\n  probeRange( x.y /* z */ )',
			errors: [at(2, 3, 'range=19-22 text="x.y" self=true within=true outside=false')],
		},
	],
});

tester.run('functions', {
	invalid: [
		{
			code: 'async function f() {\n    probeFunction(1);\n  return g;\n}',
			errors: [at(2, 5, 'fn=JS_FUNCTION_DECLARATION async=true returns=g statements=2 indent="    "')],
		},
		{
			code: 'const f = () => probeFunction(1);',
			errors: [
				at(1, 17, 'fn=JS_ARROW_FUNCTION_EXPRESSION async=false returns=probeFunction(1) statements=0 indent=""'),
			],
		},
	],
});

tester.run('fixer', {
	valid: ['async () => {\n  await probeFix(a + b);\n}'],
	invalid: [
		{
			code: 'async () => {\n  probeFix(a + b); // trailing\n}',
			errors: [at(2, 3, 'fix')],
			output: 'async () => {\n  await probeFix(replaced); // trailing\n}',
		},
	],
});

tester.run('chains without identifiers', {
	invalid: [
		{ code: 'class A { #x; m() { probeChain(this.#x); } }', errors: [at(1, 21, 'deepest=- root=-')] },
		{ code: 'probeChain()', errors: [at(1, 1, 'deepest=- root=-')] },
	],
});

tester.run('identifiers', {
	invalid: [
		{ code: 'probeIdent((a))', errors: [at(1, 1, 'identifier=a name=a')] },
		{ code: 'probeIdent({ a: 1 })', errors: [at(1, 1, 'identifier=a name=a')] },
		{ code: "probeIdent({ 'a-b': 1 })", errors: [at(1, 1, 'identifier=- name=a-b')] },
		{ code: 'probeIdent({ 1: 1 })', errors: [at(1, 1, 'identifier=- name=1')] },
	],
});

tester.run('members', {
	invalid: [
		{ code: 'probeMember(a.b)', errors: [at(1, 1, 'property=JS_NAME name=b static=b args=0')] },
		{
			code: 'class A { #b; m() { probeMember(this.#b); } }',
			errors: [at(1, 21, 'property=JS_PRIVATE_NAME name=undefined static=undefined args=0')],
		},
		{
			code: "probeMember(a[('b')])",
			errors: [at(1, 1, 'property=JS_STRING_LITERAL_EXPRESSION name=b static=undefined args=0')],
		},
		{
			code: 'probeMember(a[0])',
			errors: [at(1, 1, 'property=JS_NUMBER_LITERAL_EXPRESSION name=0 static=undefined args=0')],
		},
		{
			code: 'probeMember(a[b])',
			errors: [at(1, 1, 'property=JS_IDENTIFIER_EXPRESSION name=undefined static=undefined args=0')],
		},
		{ code: 'probeMember(f(x, (y)))', errors: [at(1, 1, 'property=undefined name=undefined static=undefined args=2')] },
		{ code: 'probeMember(new Foo)', errors: [at(1, 1, 'property=undefined name=undefined static=undefined args=0')] },
	],
});

tester.run('more literals', {
	invalid: [
		{ code: 'probeString(``)', errors: [at(1, 1, 'string=""')] },
		{ code: 'probeString(("c"))', errors: [at(1, 1, 'string="c"')] },
		{ code: 'probeString()', errors: [at(1, 1, 'string=null')] },
	],
});

tester.run('more origins', {
	invalid: [
		// type-only imports bind no value: a value reference to one doesn't resolve
		{ code: "import type { a } from 'x';\nprobeOrigin(a);", errors: [at(2, 1, 'origin=global')] },
		{ code: "import { type a } from 'x';\nprobeOrigin(a);", errors: [at(2, 1, 'origin=global')] },
		{ code: "import { 'a-b' as c } from 'x';\nprobeOrigin(c);", errors: [at(2, 1, 'origin=named:x:a-b:c')] },
		{ code: "import d, { r } from 'x';\nprobeOrigin(r);", errors: [at(2, 1, 'origin=named:x:r:r')] },
		{ code: "import d, * as ns from 'x';\nprobeOrigin(ns);", errors: [at(2, 1, 'origin=namespace:x:null:ns')] },
		{ code: "const { 'a': b } = require('m');\nprobeOrigin(b);", errors: [at(2, 1, 'origin=requireProperty:m:a:b')] },
		{ code: "const { [k]: b } = require('m');\nprobeOrigin(b);", errors: [at(2, 1, 'origin=local')] },
		{ code: "const { x: { a } } = require('m');\nprobeOrigin(a);", errors: [at(2, 1, 'origin=local')] },
		{ code: 'function f({ a }) { probeOrigin(a); }', errors: [at(1, 21, 'origin=local')] },
		{
			code: "async () => { const m = await import('m'); probeOrigin(m); }",
			errors: [at(1, 44, 'origin=requireModule:m:null:m')],
		},
		{ code: 'async () => { const m = await f(); probeOrigin(m); }', errors: [at(1, 36, 'origin=local')] },
		{ code: 'const m = require(x);\nprobeOrigin(m);', errors: [at(2, 1, 'origin=local')] },
		{ code: 'probeOrigin();', errors: [at(1, 1, 'origin=global')] },
	],
});

tester.run('identity', {
	invalid: [
		{ code: 'probeSame(x, (x))', errors: [at(1, 1, 'same=false')] },
		{ code: 'probeSame(x, y)', errors: [at(1, 1, 'same=false')] },
		{ code: 'probeSame(x, x.y)', errors: [at(1, 1, 'same=false')] },
		{ code: 'probeSame(x)', errors: [at(1, 1, 'same=false')] },
	],
});

tester.run('more functions', {
	invalid: [
		{
			code: 'probeFunction(1);',
			errors: [at(1, 1, 'fn=- async=- returns=- statements=0 indent=""')],
		},
		{
			code: 'class A {\n\tconstructor() {\n\t\tprobeFunction(1);\n\t}\n}',
			errors: [at(3, 3, 'fn=JS_CONSTRUCTOR_CLASS_MEMBER async=false returns=- statements=1 indent="\\t\\t"')],
		},
		{
			code: 'const o = { async m() { probeFunction(1); return (x); } }',
			errors: [at(1, 25, 'fn=JS_METHOD_OBJECT_MEMBER async=true returns=x statements=2 indent=""')],
		},
		{
			code: 'const f = () => probeFunction(1);',
			errors: [
				at(1, 17, 'fn=JS_ARROW_FUNCTION_EXPRESSION async=false returns=probeFunction(1) statements=0 indent=""'),
			],
		},
	],
});

const detect = (code: string, result: string, settings?: Record<string, unknown>) => {
	const lines = `${code}\nprobeDetector();`.split('\n');
	return { code: lines.join('\n'), errors: [at(lines.length, 1, result)], ...(settings ? { settings } : {}) };
};
const none = 'createEvent=false act=false debug=false presence=[] absence=[]';

tester.run('detector helpers', {
	invalid: [
		detect(
			"import { createEvent } from '@testing-library/dom';\nconst target = createEvent.click(el);",
			'createEvent=true act=false debug=false presence=[] absence=[]',
		),
		detect(
			"import * as rtl from '@testing-library/dom';\nconst target = rtl.createEvent.click(el);",
			'createEvent=true act=false debug=false presence=[] absence=[]',
		),
		detect(
			"import { createEvent } from '@testing-library/dom';\nconst target = rtl[createEvent].click(el);",
			'createEvent=true act=false debug=false presence=[] absence=[]',
		),
		detect("const target = rtl['createEvent'].click(el);", none),
		detect('const target = foo().createEvent(el);', 'createEvent=true act=false debug=false presence=[] absence=[]'),
		detect('const target = (() => 1)();', none),
		detect(
			"import { act } from 'react-dom/test-utils';\nconst target = act;",
			'createEvent=false act=true debug=false presence=[] absence=[]',
		),
		detect("import { act } from 'react-dom/test-utils';\nconst target = this.act;", none),
		detect(
			"import { act } from 'react-dom/test-utils';\nconst target = foo.act;",
			'createEvent=false act=false debug=false presence=[] absence=[]',
			{ 'testing-library/utils-module': 'test-utils' },
		),
		detect('const target = screen.debug;', 'createEvent=false act=false debug=true presence=[] absence=[]'),
		detect(
			'const target = expect(x).toBeInTheDocument;',
			'createEvent=false act=false debug=false presence=[expect(x).toBeInTheDocument] absence=[]',
		),
		detect(
			'const target = expect(x).not.toBeInTheDocument;',
			'createEvent=false act=false debug=false presence=[] absence=[expect(x).not]',
		),
		detect('const target = expect(x)[m];', none),
		detect('const target = expect(x).not[m];', none),
		detect('const target = expect(x).not;', none),
		detect('const target = expect(x);', none),
	],
});

tester.run('render declarators', {
	invalid: [
		{
			code: 'let a;\nconst b = render(), c = foo();\nprobeDeclarators();',
			errors: [at(3, 1, 'a=false b=true c=false')],
		},
	],
});

const fixer = (code: string, result: string, output: string | null) => ({ code, errors: [at(1, 1, result)], output });

tester.run('fixer operations', {
	invalid: [
		fixer("probeFixer('insertTwice', x)", 'fix', "done('insertTwice', abx)"),
		fixer("probeFixer('replaceToken', x.y)", 'fix', "done('replaceToken', replaced.y)"),
		fixer("probeFixer('replaceAppend', a + b)", 'fix', "done('replaceAppend', x!)"),
		fixer("probeFixer('replaceAppend', a + b /* c */)", 'fix', "done('replaceAppend', x! /* c */)"),
		fixer("probeFixer('removeTrivia', a.b /* c */, 1)", 'fix', "done('removeTrivia', a., 1)"),
		fixer("probeFixer('remove', -x, [y])", 'fix', "done('remove', x)"),
		fixer('probeRemoveStatement();\nx();', 'fix', 'x();'),
		fixer("probeFixer('removeDisjoint', [a], [b])", 'fix', "done('removeDisjoint', [], [])"),
		fixer("probeFixer('tokenTwice', x)", 'conflict=token replaced twice', null),
		fixer("probeFixer('nodeTwice', a + b)", 'conflict=token replaced twice', null),
		fixer("probeFixer('overlap', a + b)", 'conflict=overlapping edits', null),
		fixer("probeFixer('removeTokenTwice', x)", 'conflict=token edited twice', null),
		fixer("probeFixer('removeOverlap', [x])", 'conflict=overlapping node removals', null),
		fixer("probeFixer('editInRemoved', [x])", 'conflict=token edit inside a removed node', null),
	],
});
