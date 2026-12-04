// Generated React Testing Library corpus for the performance benchmark.

/** One test block (~25 lines) exercising most rule entry points; `i` varies names. */
function block(i: number): string {
	const v = i % 4;
	return `
describe('feature ${i}', () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});

	it('renders item ${i}', async () => {
		const user = userEvent.setup();
		const { container, rerender } = render(<Item id={${i}} label="item ${i}" />);
		expect(screen.getByRole('heading', { name: /item ${i}/i })).toBeInTheDocument();
		expect(screen.queryByText('missing ${i}')).not.toBeInTheDocument();
		await user.click(screen.getByRole('button', { name: 'open' }));
		const dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('details ${i}')).toBeVisible();
		fireEvent.change(screen.getByLabelText('name'), { target: { value: 'v${v}' } });
		await waitFor(() => expect(screen.getByDisplayValue('v${v}')).toBeInTheDocument());
		await waitForElementToBeRemoved(() => screen.queryByText('loading'));
		rerender(<Item id={${i}} label="next" />);
		expect(container.firstChild).toMatchSnapshot();
		const items = screen.getAllByTestId('row-${v}');
		expect(items).toHaveLength(${v + 1});
		act(() => {
			jest.advanceTimersByTime(${i * 10});
		});
	});
});
`;
}

export function testFile(n: number): string {
	const header = `import { act, fireEvent, render, screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Item } from '../components/Item';

function renderWithProviders(ui) {
	return render(<Providers>{ui}</Providers>);
}
`;
	let body = header;
	for (let i = 0; body.split('\n').length < 300; i++) body += block(n * 100 + i);
	return body;
}

