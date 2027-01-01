// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToolValidationMessages } from './ToolValidationMessages';

const zone = {
  name: 'get_zone_geometry',
  path: 'inputs/building-geometry/zone.shp',
};
const demand = { name: 'demand', label: 'Load Modelling' };

describe('ToolValidationMessages', () => {
  afterEach(cleanup);

  it('names missing files that no script creates', () => {
    render(
      <ToolValidationMessages
        inputError={{
          message: 'Missing input files',
          missing_inputs: [zone],
        }}
      />,
    );
    expect(screen.getByText(zone.path)).toBeTruthy();
    expect(screen.queryByText('Unable to check inputs')).toBeNull();
  });

  it('shows missing files together with the scripts to run', () => {
    render(
      <ToolValidationMessages
        inputError={{
          message: 'Missing input files',
          missing_inputs: [zone],
          script_suggestions: [demand],
        }}
        onRecheck={vi.fn()}
      />,
    );
    expect(screen.getByText(zone.path)).toBeTruthy();
    expect(screen.getByText(demand.label)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Retry/ })).toHaveLength(1);
  });

  it('offers to add a file instead of running its helper', () => {
    const onToolSelected = vi.fn();
    const onRecheck = vi.fn();
    const path = 'inputs/networks/streets.shp';
    render(
      <ToolValidationMessages
        inputError={{
          message: 'Missing input files',
          script_suggestions: [
            {
              name: 'streets-helper',
              label: 'Streets Helper',
              missing_files: [path],
            },
            {
              name: 'database-helper',
              label: 'Database Helper',
              missing_files: ['a.csv', 'b.csv'],
            },
            demand,
          ],
        }}
        onToolSelected={onToolSelected}
        onRecheck={onRecheck}
      />,
    );
    expect(screen.getByText(`or add ${path}`)).toBeTruthy();
    expect(screen.getByText('or add the 2 missing files')).toBeTruthy();
    expect(screen.getAllByText(/^or add/)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /Streets Helper/ }));
    expect(onToolSelected).toHaveBeenCalledWith('streets-helper');
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    expect(onRecheck).toHaveBeenCalledOnce();
  });

  it('works with a backend that does not return missing files', () => {
    render(
      <ToolValidationMessages
        inputError={{
          message: 'Missing input files',
          script_suggestions: [demand],
        }}
      />,
    );
    expect(screen.getByText(demand.label)).toBeTruthy();
    expect(screen.queryByText('Missing input files')).toBeNull();
  });

  it('still reports other errors', () => {
    render(<ToolValidationMessages inputError="Network Error" />);
    expect(screen.getByText('Unable to check inputs')).toBeTruthy();
  });
});
