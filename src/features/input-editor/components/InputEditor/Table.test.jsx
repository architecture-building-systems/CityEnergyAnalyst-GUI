import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { vi } from 'vitest';

import useDemoStore from 'stores/demoStore';
import { useTableStore } from 'features/input-editor/stores/inputEditorStore';
import { INDEX_COLUMN } from 'features/input-editor/constants';
import { setDataPreservingScroll } from 'utils/tabulator';
import Table from './Table';

const { mockTabulatorInstances, mockUpdateInputData, mockSelectTool } =
  vi.hoisted(() => ({
    mockTabulatorInstances: [],
    mockUpdateInputData: vi.fn(),
    mockSelectTool: vi.fn(),
  }));

vi.mock('tabulator-tables', () => {
  class MockTabulator {
    constructor(element, options) {
      this.element = element;
      this.options = options;
      this._columns = [];
      this._data = [];
      this._selected = [];
      this._filters = [];
      this.setColumns = vi.fn((cols) => {
        this._columns = cols;
      });
      this.getColumnDefinitions = vi.fn(() => this._columns);
      this.replaceData = vi.fn((data) => {
        this._data = data;
      });
      this.setData = vi.fn((data) => {
        this._data = data;
      });
      this.getData = vi.fn(() => this._data);
      this.getDataCount = vi.fn(() => this._data.length);
      this.selectRow = vi.fn((selected) => {
        this._selected = Array.isArray(selected) ? selected : [];
      });
      this.deselectRow = vi.fn(() => {
        this._selected = [];
      });
      this.getSelectedData = vi.fn(() =>
        this._data.filter((row) => this._selected.includes(row[INDEX_COLUMN])),
      );
      this.getFilters = vi.fn(() => this._filters);
      this.setFilter = vi.fn((field, type, value) => {
        this._filters = [{ field, type, value }];
      });
      this.clearFilter = vi.fn(() => {
        this._filters = [];
      });
      this.redraw = vi.fn();
      mockTabulatorInstances.push(this);
    }
  }
  return { default: MockTabulator };
});

vi.mock('utils/tabulator', async () => {
  const actual = await vi.importActual('utils/tabulator');
  return {
    ...actual,
    setDataPreservingScroll: vi.fn((table, data) =>
      actual.setDataPreservingScroll(table, data),
    ),
  };
});

vi.mock(
  'features/input-editor/hooks/updates/useUpdateInputs',
  async (importOriginal) => {
    const actual = await importOriginal();
    return {
      ...actual,
      useUpdateInputs: () => mockUpdateInputData,
      useDeleteBuildings: () => vi.fn(),
      useDuplicateBuilding: () => vi.fn(),
    };
  },
);

vi.mock('features/project/stores/tool-card', () => ({
  useSelectTool: () => mockSelectTool,
}));

vi.mock('utils/electron', () => ({
  isElectron: () => false,
}));

const columns = {
  zone: {
    [INDEX_COLUMN]: { type: 'string' },
    height_ag: {
      type: 'float',
      min: 0,
      description: 'Building height above ground',
    },
    floors_ag: {
      type: 'int',
      min: 1,
      description: 'Floors above ground',
    },
  },
};

const makeTables = (heightB1000 = 10) => ({
  zone: {
    B1000: { height_ag: heightB1000, floors_ag: 3 },
    B1001: { height_ag: 15, floors_ag: 5 },
  },
});

const initialDemoState = useDemoStore.getInitialState();
const initialTableState = useTableStore.getInitialState();

beforeEach(() => {
  mockTabulatorInstances.length = 0;
  mockUpdateInputData.mockReset();
  mockSelectTool.mockReset();
  setDataPreservingScroll.mockClear();
  useDemoStore.setState(initialDemoState, true);
  useTableStore.setState(initialTableState, true);
});

describe('Table', () => {
  it('preserves scroll position (skips setDataPreservingScroll) when tables[tab] updates from cellEdited', () => {
    const tables1 = makeTables(10);
    const { rerender } = render(
      <Table tab="zone" tables={tables1} columns={columns} />,
    );

    expect(mockTabulatorInstances).toHaveLength(1);
    const instance = mockTabulatorInstances[0];
    expect(setDataPreservingScroll).toHaveBeenCalledTimes(1);
    setDataPreservingScroll.mockClear();

    // Simulate an in-table edit triggering cellEdited followed by store update
    act(() => {
      instance.options.cellEdited({
        getData: () => ({ [INDEX_COLUMN]: 'B1000' }),
        getField: () => 'height_ag',
        getValue: () => 20,
      });
    });

    expect(mockUpdateInputData).toHaveBeenCalledWith(
      'zone',
      ['B1000'],
      [{ property: 'height_ag', value: 20 }],
    );

    const tables2 = makeTables(20);
    rerender(<Table tab="zone" tables={tables2} columns={columns} />);

    // Scroll preservation: editedHereRef skips setDataPreservingScroll once
    expect(setDataPreservingScroll).not.toHaveBeenCalled();

    // A subsequent external update (not preceded by cellEdited) DOES sync data
    const tables3 = makeTables(25);
    rerender(<Table tab="zone" tables={tables3} columns={columns} />);

    expect(setDataPreservingScroll).toHaveBeenCalledTimes(1);
    expect(setDataPreservingScroll).toHaveBeenCalledWith(
      instance,
      expect.arrayContaining([
        expect.objectContaining({ [INDEX_COLUMN]: 'B1000', height_ag: 25 }),
      ]),
    );
  });

  it('does not rebuild columnDef or call setDataPreservingScroll when selected, driftedCells, rowsWithoutGeometry, or identical driftedColumns change', () => {
    const tables = makeTables(10);
    const { rerender } = render(
      <Table
        tab="zone"
        tables={tables}
        columns={columns}
        driftedColumns={['height_ag']}
        driftedCells={{}}
        rowsWithoutGeometry={[]}
      />,
    );

    const instance = mockTabulatorInstances[0];
    expect(instance.setColumns).toHaveBeenCalledTimes(1);
    expect(setDataPreservingScroll).toHaveBeenCalledTimes(1);

    instance.setColumns.mockClear();
    instance.redraw.mockClear();
    setDataPreservingScroll.mockClear();

    // 1. Changing selected in store
    act(() => {
      useTableStore.getState().setSelected(['B1000'], 'map');
    });
    expect(instance.setColumns).not.toHaveBeenCalled();
    expect(setDataPreservingScroll).not.toHaveBeenCalled();
    expect(instance.selectRow).toHaveBeenCalledWith(['B1000']);

    // 2. Changing driftedCells
    rerender(
      <Table
        tab="zone"
        tables={tables}
        columns={columns}
        driftedColumns={['height_ag']}
        driftedCells={{ B1000: new Map([['height_ag', 12]]) }}
        rowsWithoutGeometry={[]}
      />,
    );
    expect(instance.setColumns).not.toHaveBeenCalled();
    expect(setDataPreservingScroll).not.toHaveBeenCalled();
    expect(instance.redraw).toHaveBeenCalledWith(true);

    instance.redraw.mockClear();

    // 3. Changing rowsWithoutGeometry
    rerender(
      <Table
        tab="zone"
        tables={tables}
        columns={columns}
        driftedColumns={['height_ag']}
        driftedCells={{ B1000: new Map([['height_ag', 12]]) }}
        rowsWithoutGeometry={['B1001']}
      />,
    );
    expect(instance.setColumns).not.toHaveBeenCalled();
    expect(setDataPreservingScroll).not.toHaveBeenCalled();
    expect(instance.redraw).toHaveBeenCalledWith(true);

    // 4. Fresh driftedColumns array with identical contents
    rerender(
      <Table
        tab="zone"
        tables={tables}
        columns={columns}
        driftedColumns={['height_ag']}
        driftedCells={{ B1000: new Map([['height_ag', 12]]) }}
        rowsWithoutGeometry={['B1001']}
      />,
    );
    expect(instance.setColumns).not.toHaveBeenCalled();
    expect(setDataPreservingScroll).not.toHaveBeenCalled();

    // 5. Actually changing driftedColumns contents DOES update columnDef
    rerender(
      <Table
        tab="zone"
        tables={tables}
        columns={columns}
        driftedColumns={['height_ag', 'floors_ag']}
        driftedCells={{ B1000: new Map([['height_ag', 12]]) }}
        rowsWithoutGeometry={['B1001']}
      />,
    );
    expect(instance.setColumns).toHaveBeenCalledTimes(1);
    expect(setDataPreservingScroll).not.toHaveBeenCalled();
  });

  it('exposes the mounted Tabulator instance to TableButtons and EditSelectedModal', async () => {
    const tables = makeTables(10);
    render(<Table tab="zone" tables={tables} columns={columns} />);

    const instance = mockTabulatorInstances[0];
    expect(instance).toBeDefined();

    // TableButtons "Select All" reads tabulator.current.getData()
    fireEvent.click(screen.getByRole('button', { name: 'Select All' }));
    expect(useTableStore.getState().selected).toEqual(['B1000', 'B1001']);

    // TableButtons "Filter on Selection" calls tabulator.current.setFilter
    fireEvent.click(
      screen.getByRole('button', { name: 'Filter on Selection' }),
    );
    expect(instance.setFilter).toHaveBeenCalledWith(INDEX_COLUMN, 'in', [
      'B1000',
      'B1001',
    ]);

    // TableButtons "Edit Selection" opens EditSelectedModal with inputTable={tabulator.current}
    fireEvent.click(screen.getByRole('button', { name: 'Edit Selection' }));
    await waitFor(() => {
      expect(screen.getByText('Edit zone Table')).toBeInTheDocument();
    });
    expect(instance.getColumnDefinitions).toHaveBeenCalled();
    expect(instance.getSelectedData).toHaveBeenCalled();
    expect(screen.getByLabelText('height_ag')).toBeInTheDocument();
    expect(screen.getByLabelText('floors_ag')).toBeInTheDocument();
  });

  it('uses the latest onFitHeightChange callback when renderComplete fires', () => {
    const tables = makeTables(10);
    const firstHandler = vi.fn();
    const secondHandler = vi.fn();

    const { rerender } = render(
      <Table
        tab="zone"
        tables={tables}
        columns={columns}
        onFitHeightChange={firstHandler}
      />,
    );

    const instance = mockTabulatorInstances[0];

    // Mock DOM nodes for reportFitHeight inside TableEditor
    const headerEl = document.createElement('div');
    headerEl.className = 'tabulator-header';
    Object.defineProperty(headerEl, 'offsetHeight', { value: 30 });
    const rowEl = document.createElement('div');
    rowEl.className = 'tabulator-row';
    Object.defineProperty(rowEl, 'offsetHeight', { value: 24 });
    Object.defineProperty(instance.element, 'offsetHeight', {
      value: 300,
      configurable: true,
    });
    instance.element.appendChild(headerEl);
    instance.element.appendChild(rowEl);

    rerender(
      <Table
        tab="zone"
        tables={tables}
        columns={columns}
        onFitHeightChange={secondHandler}
      />,
    );

    act(() => {
      instance.options.renderComplete();
    });

    expect(firstHandler).not.toHaveBeenCalled();
    expect(secondHandler).toHaveBeenCalledWith({
      headerHeight: 30,
      rowHeight: 24,
      rowCount: 2,
      container: 300,
    });
  });

  it('renders ScriptSuggestion when table data or schema is null', () => {
    render(
      <Table
        tab="typology"
        tables={{ typology: null }}
        columns={{ typology: null }}
      />,
    );

    const toolBtn = screen.getByRole('button', { name: 'data-migrator' });
    fireEvent.click(toolBtn);
    expect(mockSelectTool).toHaveBeenCalledWith('data-migrator');
  });
});
