import { fireEvent, render, screen } from '@testing-library/react';

import KpiPicker from './KpiPicker';

const mockUseFetchKpiRegistry = vi.fn();
const mockUseFetchKpiParameters = vi.fn();

vi.mock('../hooks/useFetchKpis', () => ({
  useFetchKpiRegistry: (...args) => mockUseFetchKpiRegistry(...args),
  useFetchKpiParameters: (...args) => mockUseFetchKpiParameters(...args),
}));

const KPI_LIST = [
  {
    id: 'demand.total',
    category: 'demand',
    label: 'Total Demand',
    unit: 'MWh',
    has_parameters: true,
    display_units: [{ unit: 'MWh' }, { unit: 'kWh' }],
  },
  {
    id: 'renewable-energy-potentials.pv',
    category: 'renewable-energy-potentials',
    label: 'PV Generation',
    unit: 'kWh',
    has_parameters: false,
  },
];

describe('KpiPicker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseFetchKpiRegistry.mockReturnValue({
      data: { kpis: KPI_LIST },
      isLoading: false,
      isError: false,
      error: null,
    });
    mockUseFetchKpiParameters.mockReturnValue({
      data: { parameters: {} },
      isLoading: false,
      isError: false,
    });
  });

  it('sends derived defaults to useFetchKpiParameters so dependent dropdown options load', () => {
    mockUseFetchKpiParameters.mockImplementation(({ kpiId, args }) => {
      if (!kpiId) {
        return { data: undefined, isLoading: false, isError: false };
      }
      const hasPlan = args?.plan_name === 'plan-a';
      return {
        data: {
          parameters: {
            plan_name: {
              label: 'Plan',
              default: 'plan-a',
              choices: [{ value: 'plan-a', label: 'Plan A' }],
            },
            phase: {
              label: 'Phase',
              default: hasPlan ? 'phase-1' : null,
              choices: hasPlan
                ? [
                    { value: 'phase-1', label: 'Phase 1' },
                    { value: 'phase-2', label: 'Phase 2' },
                  ]
                : [],
            },
          },
        },
        isLoading: false,
        isError: false,
      };
    });

    const onConfirm = vi.fn();
    render(
      <KpiPicker
        open={true}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
        project="/p"
        scenario="baseline"
      />,
    );

    fireEvent.click(screen.getByLabelText(/Total Demand/i));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    // Step 2 refetches with the derived default plan_name so dependent Phase choices load.
    const step2Calls = mockUseFetchKpiParameters.mock.calls
      .map(([arg]) => arg)
      .filter((arg) => arg.kpiId === 'demand.total');
    expect(step2Calls.some((arg) => arg.args?.plan_name === 'plan-a')).toBe(
      true,
    );

    // Phase dropdown is enabled and selectable.
    const phaseCombobox = screen.getAllByRole('combobox')[1];
    expect(phaseCombobox).not.toBeDisabled();
    fireEvent.mouseDown(phaseCombobox);
    fireEvent.click(screen.getByTitle('Phase 2'));

    fireEvent.click(screen.getByRole('button', { name: 'Add KPI' }));
    expect(onConfirm).toHaveBeenCalledWith(
      'demand.total',
      { plan_name: 'plan-a', phase: 'phase-2' },
      null,
    );
  });

  it('resets step, draft args, display unit, and active collapse group on reopen', () => {
    mockUseFetchKpiParameters.mockImplementation(({ kpiId }) => {
      if (!kpiId) {
        return { data: undefined, isLoading: false, isError: false };
      }
      return {
        data: {
          parameters: {
            plan: {
              label: 'Plan',
              default: 'plan-a',
              choices: [{ value: 'plan-a', label: 'Plan A' }],
            },
          },
        },
        isLoading: false,
        isError: false,
      };
    });

    const { rerender } = render(
      <KpiPicker
        open={true}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
        project="/p"
        scenario="baseline"
        initialFeature="renewable-energy-potentials"
      />,
    );

    // Initially pre-expanded to initialFeature's group.
    expect(
      screen.getByText('PV Generation').closest('.ant-collapse-item'),
    ).toHaveClass('ant-collapse-item-active');

    // User expands Energy Demand Forecasting group, picks KPI, advances to Step 2, picks kWh unit.
    fireEvent.click(screen.getByText('Energy Demand Forecasting'));
    fireEvent.click(screen.getByLabelText(/Total Demand/i));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Configure Total Demand')).toBeInTheDocument();

    const unitCombobox = screen.getAllByRole('combobox')[1];
    fireEvent.mouseDown(unitCombobox);
    fireEvent.click(screen.getByTitle('kWh'));

    // Close and reopen -> resets to Step 1 with initialFeature group expanded.
    rerender(
      <KpiPicker
        open={false}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
        project="/p"
        scenario="baseline"
        initialFeature="renewable-energy-potentials"
      />,
    );
    rerender(
      <KpiPicker
        open={true}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
        project="/p"
        scenario="baseline"
        initialFeature="renewable-energy-potentials"
      />,
    );

    expect(screen.getByText('Add KPI card')).toBeInTheDocument();
    expect(
      screen.getByText('PV Generation').closest('.ant-collapse-item'),
    ).toHaveClass('ant-collapse-item-active');

    // Advancing to Step 2 again shows base unit MWh (displayUnitDraft reset).
    fireEvent.click(screen.getByText('Energy Demand Forecasting'));
    fireEvent.click(screen.getByLabelText(/Total Demand/i));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByTitle('MWh')).toBeInTheDocument();
  });

  it('prunes stale dependent parameter values when paramSpec choices change and keeps user Collapse panel on registry refetch', () => {
    let phaseChoices = [
      { value: 'phase-1', label: 'Phase 1' },
      { value: 'phase-2', label: 'Phase 2' },
    ];
    let phaseDefault = 'phase-1';

    mockUseFetchKpiParameters.mockImplementation(({ kpiId }) => {
      if (!kpiId) {
        return { data: undefined, isLoading: false, isError: false };
      }
      return {
        data: {
          parameters: {
            phase: {
              label: 'Phase',
              default: phaseDefault,
              choices: phaseChoices,
            },
          },
        },
        isLoading: false,
        isError: false,
      };
    });

    const onConfirm = vi.fn();
    const { rerender } = render(
      <KpiPicker
        open={true}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
        project="/p"
        scenario="baseline"
      />,
    );

    // User switches collapse panel to Renewable Energy Potential Assessment,
    // and registry returns a new array reference: user's open panel stays open.
    fireEvent.click(screen.getByText('Renewable Energy Potential Assessment'));
    mockUseFetchKpiRegistry.mockReturnValue({
      data: { kpis: [...KPI_LIST] },
      isLoading: false,
      isError: false,
      error: null,
    });
    rerender(
      <KpiPicker
        open={true}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
        project="/p"
        scenario="baseline"
      />,
    );
    expect(
      screen.getByText('PV Generation').closest('.ant-collapse-item'),
    ).toHaveClass('ant-collapse-item-active');

    // Switch back to Energy Demand Forecasting, select Total Demand -> Step 2.
    fireEvent.click(screen.getByText('Energy Demand Forecasting'));
    fireEvent.click(screen.getByLabelText(/Total Demand/i));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    // Select phase-2 explicitly via AntD Select.
    const select = screen.getAllByRole('combobox')[0];
    fireEvent.mouseDown(select);
    fireEvent.click(screen.getByTitle('Phase 2'));

    // Now choices update so phase-2 is no longer valid and default is phase-3.
    phaseChoices = [{ value: 'phase-3', label: 'Phase 3' }];
    phaseDefault = 'phase-3';
    rerender(
      <KpiPicker
        open={true}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
        project="/p"
        scenario="baseline"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add KPI' }));
    expect(onConfirm).toHaveBeenCalledWith(
      'demand.total',
      { phase: 'phase-3' },
      null,
    );
  });

  it('clears stale parameter value when paramSpec choices become empty []', () => {
    let phaseChoices = [
      { value: 'phase-1', label: 'Phase 1' },
      { value: 'phase-2', label: 'Phase 2' },
    ];
    let phaseDefault = 'phase-1';

    mockUseFetchKpiParameters.mockImplementation(({ kpiId }) => {
      if (!kpiId) {
        return { data: undefined, isLoading: false, isError: false };
      }
      return {
        data: {
          parameters: {
            phase: {
              label: 'Phase',
              default: phaseDefault,
              choices: phaseChoices,
            },
          },
        },
        isLoading: false,
        isError: false,
      };
    });

    const onConfirm = vi.fn();
    const { rerender } = render(
      <KpiPicker
        open={true}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
        project="/p"
        scenario="baseline"
      />,
    );

    fireEvent.click(screen.getByLabelText(/Total Demand/i));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    const select = screen.getAllByRole('combobox')[0];
    fireEvent.mouseDown(select);
    fireEvent.click(screen.getByTitle('Phase 2'));

    // Dependent parameter becomes unavailable -> empty choices & null default.
    phaseChoices = [];
    phaseDefault = null;
    rerender(
      <KpiPicker
        open={true}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
        project="/p"
        scenario="baseline"
      />,
    );

    expect(
      select.closest('.ant-select').querySelector('.ant-select-content-value'),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add KPI' }));
    expect(onConfirm).toHaveBeenCalledWith('demand.total', null, null);
  });

  it('does not display or submit an invalid param.default that is absent from choices', () => {
    mockUseFetchKpiParameters.mockImplementation(({ kpiId }) => {
      if (!kpiId) {
        return { data: undefined, isLoading: false, isError: false };
      }
      return {
        data: {
          parameters: {
            phase: {
              label: 'Phase',
              default: 'stale-default',
              choices: [{ value: 'phase-1', label: 'Phase 1' }],
            },
          },
        },
        isLoading: false,
        isError: false,
      };
    });

    const onConfirm = vi.fn();
    render(
      <KpiPicker
        open={true}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
        project="/p"
        scenario="baseline"
      />,
    );

    fireEvent.click(screen.getByLabelText(/Total Demand/i));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    const select = screen.getAllByRole('combobox')[0];
    const contentVal = select
      .closest('.ant-select')
      .querySelector('.ant-select-content-value');
    expect(contentVal).toBeNull();
    expect(screen.queryByText('stale-default')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add KPI' }));
    expect(onConfirm).toHaveBeenCalledWith('demand.total', null, null);
  });
});
