import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

vi.mock('features/tools/hooks', () => ({
  useToolList: () => ({
    data: { Demand: [{ name: 'demand', label: 'Demand forecasting' }] },
  }),
}));
vi.mock('features/project/stores/tool-card', () => ({
  useSelectTool: () => vi.fn(),
}));

import Toolbar from './Toolbar';

it('hides the category tooltip once its menu is open', async () => {
  const { container } = render(<Toolbar />);
  const icon = container.querySelector('.cea-card-toolbar-icon');

  await userEvent.hover(icon);
  const tooltip = await screen.findByRole('tooltip');
  expect(tooltip).toHaveTextContent('Demand');

  await userEvent.click(icon);
  expect(await screen.findByText('Demand forecasting')).toBeInTheDocument();
  // jsdom never finishes the fade-out, so accept a tooltip that is leaving
  await waitFor(() =>
    expect(tooltip.closest('.ant-tooltip').className).toMatch(/-leave|-hidden/),
  );
});
