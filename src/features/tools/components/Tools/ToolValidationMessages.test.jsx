// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ToolValidationMessages } from './ToolValidationMessages';

const streets = {
  name: 'get_street_network',
  path: 'inputs/networks/streets.shp',
};
const demand = { name: 'demand', label: 'Load Modelling' };

describe('ToolValidationMessages', () => {
  afterEach(cleanup);

  it('names missing files that no script creates', () => {
    render(
      <ToolValidationMessages
        inputError={{
          message: 'Missing input files',
          missing_inputs: [streets],
        }}
      />,
    );
    expect(screen.getByText(streets.path)).toBeTruthy();
    expect(screen.queryByText('Unable to check inputs')).toBeNull();
  });

  it('shows missing files together with the scripts to run', () => {
    render(
      <ToolValidationMessages
        inputError={{
          message: 'Missing input files',
          missing_inputs: [streets],
          script_suggestions: [demand],
        }}
      />,
    );
    expect(screen.getByText(streets.path)).toBeTruthy();
    expect(screen.getByText(demand.label)).toBeTruthy();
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
