import rule from '../../src/rules/prefer-find-by.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

const WF = "import { waitFor } from '@testing-library/react';\n";

const data = (prevQuery: string, queryVariant = 'findBy') => ({
	queryVariant,
	queryMethod: prevQuery.split('By')[1],
	prevQuery,
});

new BiomeRuleTester(rule.name, rule.messages).run('Biome-specific cases', {
	valid: [
		{
			name: 'optional chaining on the query (ESTree ChainExpression body)',
			code: "import { waitFor, screen } from '@testing-library/react';\nasync () => {\n  await waitFor(() => screen?.getByText('a'));\n}",
		},
		{
			name: 'optional call of waitFor',
			code: "import { waitFor, screen } from '@testing-library/react';\nasync () => {\n  await waitFor?.(() => screen.getByText('a'));\n}",
		},
		{
			name: 'TS wrapper around the query call',
			code: "import { waitFor, screen } from '@testing-library/react';\nasync () => {\n  await waitFor(() => screen.getByText('a') as HTMLElement);\n}",
		},
		{
			name: 'private name callee (ESTree PrivateIdentifier property)',
			code: `${WF}class A {\n  #getByText() {}\n  async m() {\n    await waitFor(() => this.#getByText('a'));\n  }\n}`,
		},
		{
			name: 'negated presence matcher with a computed string property',
			code: `${WF}async () => {\n  const { getByText } = render(<A />);\n  await waitFor(() => expect(getByText('a')).not['toBeNull']());\n}`,
		},
		{
			name: 'query on an object without a resolvable caller',
			code: `${WF}async () => {\n  await waitFor(() => foo(bar).getByText('a'));\n  await waitFor(() => foo(bar()).getByText('a'));\n  await waitFor(() => foo(a.b.c()).getByText('a'));\n  await waitFor(() => a.b.getByText('a'));\n  await waitFor(() => x(a.b.c()).not.getByText('a'));\n  await waitFor(() => this.getByText('a'));\n  await waitFor(() => screen['getByText']('a'));\n}`,
		},
		{
			name: 'query name without a method after `By` (upstream throws for the direct and async-block shapes)',
			code: `${WF}async () => {\n  await waitFor(() => screen.getByBy('a'));\n  await waitFor(() => getByBy('a'));\n  await waitFor(async () => {\n    const el = await findByBy('a');\n  });\n}`,
		},
		{
			name: 'async block without an awaited findBy call declarator',
			code: `${WF}async () => {\n  await waitFor(async () => {\n    let a;\n    const b = 1, c = await foo;\n    const d = await screen?.findByText('a');\n  });\n}`,
		},
		{
			name: 'waitFor not awaited',
			code: "import { waitFor, screen } from '@testing-library/react';\nasync () => {\n  waitFor(() => screen.getByText('a'));\n}",
		},
	],
	invalid: [
		{
			name: 'script source (require), screen query without fix',
			filename: 'MyComponent.test.js',
			code: "const { waitFor, screen } = require('@testing-library/react');\nasync function f() {\n  await waitFor(() => screen.getByText('a'));\n}",
			errors: [{ messageId: 'preferFindBy', data: data('getByText'), line: 3, column: 9, endLine: 3, endColumn: 45 }],
			output: null,
		},
		{
			name: 'parenthesised waitFor call and query body',
			code: "import { waitFor } from '@testing-library/react';\nasync () => {\n  const { getByText } = render(<A />);\n  await (waitFor(() => (getByText('a'))));\n}",
			errors: [{ messageId: 'preferFindBy', data: data('getByText'), line: 4, column: 10, endLine: 4, endColumn: 41 }],
			output:
				"import { waitFor } from '@testing-library/react';\nasync () => {\n  const { getByText, findByText } = render(<A />);\n  await (findByText('a'));\n}",
		},
		{
			name: 'comment inside the extended destructuring is kept',
			code: "import { waitFor } from '@testing-library/react';\nasync () => {\n  const { getAllByRole /* queries */ } = render(<A />);\n  await waitFor(() => getAllByRole('button'));\n}",
			errors: [
				{
					messageId: 'preferFindBy',
					data: data('getAllByRole', 'findAllBy'),
					line: 4,
					column: 9,
					endLine: 4,
					endColumn: 46,
				},
			],
			output:
				"import { waitFor } from '@testing-library/react';\nasync () => {\n  const { getAllByRole /* queries */, findAllByRole } = render(<A />);\n  await findAllByRole('button');\n}",
		},
		{
			name: 'shadowed query binding: the outer destructuring is not extended',
			code: "import { waitFor, screen } from '@testing-library/react';\nconst { getByText } = render(<A />);\nit('x', async () => {\n  const getByText = screen.getByText;\n  await waitFor(() => getByText('a'));\n});",
			errors: [{ messageId: 'preferFindBy', data: data('getByText'), line: 5, column: 9, endLine: 5, endColumn: 38 }],
			output:
				"import { waitFor, screen } from '@testing-library/react';\nconst { getByText } = render(<A />);\nit('x', async () => {\n  const getByText = screen.getByText;\n  await findByText('a');\n});",
		},
		{
			name: 'destructuring with a default value is not extended',
			code: "import { waitFor } from '@testing-library/react';\nasync () => {\n  const { getByText = fallback } = render(<A />);\n  await waitFor(() => getByText('a'));\n}",
			errors: [{ messageId: 'preferFindBy', data: data('getByText'), line: 4, column: 9, endLine: 4, endColumn: 38 }],
			output:
				"import { waitFor } from '@testing-library/react';\nasync () => {\n  const { getByText = fallback } = render(<A />);\n  await findByText('a');\n}",
		},
		{
			name: 'computed identifier property on screen: reported without a fix',
			code: "import { waitFor, screen } from '@testing-library/react';\nasync () => {\n  await waitFor(() => screen[getByText]('a'));\n}",
			errors: [{ messageId: 'preferFindBy', data: data('getByText'), line: 3, column: 9, endLine: 3, endColumn: 46 }],
			output: null,
		},
		{
			name: 'destructuring with non-identifier and computed keys is extended',
			code: `${WF}async () => {\n  const { getByText, k: v, 'a-b': ab, 1: one, [foo]: f, ['x']: y } = render(<A />);\n  await waitFor(() => getByText('a'));\n}`,
			errors: [{ messageId: 'preferFindBy', data: data('getByText'), line: 4, column: 9, endLine: 4, endColumn: 38 }],
			output: `${WF}async () => {\n  const { getByText, k: v, 'a-b': ab, 1: one, [foo]: f, ['x']: y, findByText } = render(<A />);\n  await findByText('a');\n}`,
		},
		{
			name: 'computed identifier key naming the findBy query counts as declared (upstream)',
			code: `${WF}async () => {\n  const { getByText, [findByText]: f } = render(<A />);\n  await waitFor(() => getByText('a'));\n}`,
			errors: [{ messageId: 'preferFindBy', data: data('getByText'), line: 4, column: 9, endLine: 4, endColumn: 38 }],
			output: `${WF}async () => {\n  const { getByText, [findByText]: f } = render(<A />);\n  await findByText('a');\n}`,
		},
		{
			name: 'destructuring with a rest element is extended before it (improvement: upstream appends after it, a syntax error)',
			code: `${WF}async () => {\n  const { getByText, ...rest } = render(<A />);\n  await waitFor(() => getByText('a'));\n}`,
			errors: [{ messageId: 'preferFindBy', data: data('getByText'), line: 4, column: 9, endLine: 4, endColumn: 38 }],
			output: `${WF}async () => {\n  const { getByText, findByText, ...rest } = render(<A />);\n  await findByText('a');\n}`,
		},
		{
			name: 'already destructured findBy is not duplicated',
			code: "import { waitFor } from '@testing-library/react';\nasync () => {\n  const { getByText, findByText } = render(<A />);\n  await waitFor(() => getByText('a'));\n}",
			errors: [{ messageId: 'preferFindBy', data: data('getByText'), line: 4, column: 9, endLine: 4, endColumn: 38 }],
			output:
				"import { waitFor } from '@testing-library/react';\nasync () => {\n  const { getByText, findByText } = render(<A />);\n  await findByText('a');\n}",
		},
		{
			name: 'expect-wrapped screen query with options',
			code: "import { waitFor, screen } from '@testing-library/react';\nasync () => {\n  await waitFor(() => expect(screen.getByRole('button')).toBeInTheDocument(), { timeout: 100 });\n}",
			errors: [{ messageId: 'preferFindBy', data: data('getByRole'), line: 3, column: 9, endLine: 3, endColumn: 96 }],
			output:
				"import { waitFor, screen } from '@testing-library/react';\nasync () => {\n  expect(await screen.findByRole('button', { timeout: 100 })).toBeInTheDocument();\n}",
		},
	],
});
