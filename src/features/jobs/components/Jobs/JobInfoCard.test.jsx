import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import JobInfoCard from './JobInfoCard';

vi.mock('features/jobs/stores/jobsStore', () => ({
  default: () => ({
    deleteJob: vi.fn(),
    cancelJob: vi.fn(),
  }),
}));

vi.mock('./JobInfoModal', () => ({
  default: () => null,
}));

const baseJob = {
  id: 'job-12345678',
  script: 'demand',
  script_label: 'Demand',
  scenario_name: 'baseline',
  state: 2,
  duration: 90,
  start_time: '2026-01-01T00:00:00Z',
};

describe('JobInfoCard', () => {
  it('preserves StateIcon DOM node identity across re-renders (e.g., hover)', () => {
    const { container } = render(<JobInfoCard id={baseJob.id} job={baseJob} />);

    const card = container.querySelector('.cea-job-info-card');
    const prevSvg = container.querySelector('.cea-status-bar-icon svg');
    expect(prevSvg).not.toBeNull();

    fireEvent.mouseEnter(card);

    const nextSvg = container.querySelector('.cea-status-bar-icon svg');
    expect(nextSvg).toBe(prevSvg);
  });

  it.each([
    [0, 'clock-circle'],
    [1, 'loading'],
    [2, 'check-circle'],
    [3, 'exclamation-circle'],
    [4, 'close-circle'],
    [5, 'question-circle'],
  ])('renders the expected icon for job state %i', (state, iconLabel) => {
    const { container } = render(
      <JobInfoCard id={baseJob.id} job={{ ...baseJob, state }} />,
    );

    const icon = container.querySelector('.cea-status-bar-icon [role="img"]');
    expect(icon).toHaveAttribute('aria-label', iconLabel);
  });
});
