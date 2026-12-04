import rule from '../../src/rules/prefer-find-by.ts';
import { BiomeRuleTester, describeUpstreamRule } from '../harness/vitest.ts';

describeUpstreamRule(rule.name);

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
