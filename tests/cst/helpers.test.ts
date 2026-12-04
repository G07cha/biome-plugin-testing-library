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
			errors: [at(2, 5, 'fn=JS_FUNCTION_DECLARATION async=true returns=g indent="    "')],
		},
		{
			code: 'const f = () => probeFunction(1);',
			errors: [at(1, 17, 'fn=JS_ARROW_FUNCTION_EXPRESSION async=false returns=probeFunction(1) indent=""')],
		},
	],
});

tester.run('fixer', {
	invalid: [
		{
			code: 'async () => {\n  probeFix(a + b); // trailing\n}',
			errors: [at(2, 3, 'fix')],
			output: 'async () => {\n  await probeFix(replaced); // trailing\n}',
		},
	],
});
