import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ScheduleAreaChart } from './ScheduleAreaChart';

let lastChartProps = null;

vi.mock('chart.js', () => ({
  Chart: { register: vi.fn() },
  CategoryScale: {},
  LinearScale: {},
  PointElement: {},
  LineElement: {},
  Filler: {},
  Title: {},
  Tooltip: {},
  Legend: {},
}));

vi.mock('chartjs-plugin-dragdata', () => ({
  default: {},
}));

vi.mock('react-chartjs-2', () => ({
  Line: (props) => {
    lastChartProps = props;
    return <div data-testid="schedule-line-chart" />;
  },
}));

describe('ScheduleAreaChart', () => {
  it('renders Line chart with 24-hour labels when given a 24-element array', () => {
    lastChartProps = null;
    const data = Array.from({ length: 24 }, (_, i) => i / 24);

    render(
      <ScheduleAreaChart data={data} title="Occupancy" readOnly={false} />,
    );

    expect(screen.getByTestId('schedule-line-chart')).toBeInTheDocument();
    expect(lastChartProps.data.labels).toHaveLength(24);
    expect(lastChartProps.data.labels[0]).toBe('0:00');
    expect(lastChartProps.data.labels[23]).toBe('23:00');
    expect(lastChartProps.data.datasets[0].label).toBe('Occupancy');
    expect(lastChartProps.data.datasets[0].data).toBe(data);
    expect(lastChartProps.data.datasets[0].dragData).toBe(true);
  });

  it('renders Loading chart... when data is null or transitions from valid array to null', () => {
    const data = Array.from({ length: 24 }, () => 0.5);

    const { rerender } = render(<ScheduleAreaChart data={null} />);
    expect(screen.getByText('Loading chart...')).toBeInTheDocument();

    rerender(<ScheduleAreaChart data={data} title="Lighting" readOnly />);
    expect(screen.getByTestId('schedule-line-chart')).toBeInTheDocument();
    expect(lastChartProps.data.datasets[0].dragData).toBe(false);

    rerender(<ScheduleAreaChart data={null} title="Lighting" />);
    expect(screen.queryByTestId('schedule-line-chart')).not.toBeInTheDocument();
    expect(screen.getByText('Loading chart...')).toBeInTheDocument();
  });
});
