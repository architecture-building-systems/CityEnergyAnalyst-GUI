import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import useDatabaseEditorStore from 'features/database-editor/stores/databaseEditorStore';

import { TableDataset } from './table-dataset';

const tabulatorInstances = [];
const setColumnsCalls = [];

vi.mock('tabulator-tables', () => {
  class MockTabulator {
    constructor(_el, config) {
      this.config = config;
      tabulatorInstances.push(this);
    }
    setColumns(cols) {
      setColumnsCalls.push(cols);
    }
    replaceData() {}
    setData() {}
    getSelectedRows() {
      return [];
    }
    getSelectedData() {
      return [];
    }
    getRows() {
      return [];
    }
    getData() {
      return [];
    }
  }
  return { default: MockTabulator };
});

vi.mock('stores/demoStore', () => ({
  useDemoMode: () => false,
}));

vi.mock('components/HiddenInDemo', () => ({
  HiddenInDemo: ({ children }) => children,
  withHiddenInDemo: (Component) => Component,
}));

vi.mock('./column-schema', () => ({
  TableColumnSchema: () => null,
}));

vi.mock('features/database-editor/stores/databaseEditorStore', async () => {
  const actual = await vi.importActual(
    'features/database-editor/stores/databaseEditorStore',
  );
  return {
    ...actual,
    useGetDatabaseColumnChoices: () => () => [],
    useUpdateDatabaseData: () => vi.fn(),
    useRenameDatabaseRowIndex: () => vi.fn(),
    useMaterialsAvailable: () => true,
  };
});

const initialStoreState = useDatabaseEditorStore.getInitialState();

describe('TableDataset', () => {
  beforeEach(() => {
    tabulatorInstances.length = 0;
    setColumnsCalls.length = 0;
    useDatabaseEditorStore.setState(initialStoreState, true);
  });

  it('updates tabulatorColumns when dataKey changes so indexColumn editable checks the new dataKey', () => {
    const firstKey = ['ARCHETYPES', 'USE', 'A'];
    const secondKey = ['ARCHETYPES', 'USE', 'B'];
    const data = [{ code: 'ROW_1', value: 1 }];
    const schema = {
      columns: {
        code: { type: 'string' },
        value: { type: 'int' },
      },
    };

    const { rerender } = render(
      <TableDataset
        dataKey={firstKey}
        data={data}
        indexColumn="code"
        schema={schema}
      />,
    );

    expect(tabulatorInstances).toHaveLength(1);
    const initialIndexCol = tabulatorInstances[0].config.columns.find(
      (c) => c.field === 'code',
    );
    expect(initialIndexCol).toBeDefined();

    // Only secondKey has a newly created ROW_1 in store changes.
    useDatabaseEditorStore.setState({
      changes: [{ action: 'create', dataKey: secondKey, index: 'ROW_1' }],
    });

    const mockCell = {
      getRow: () => ({ getIndex: () => 'ROW_1' }),
    };

    expect(initialIndexCol.editable(mockCell)).toBe(false);

    rerender(
      <TableDataset
        dataKey={secondKey}
        data={data}
        indexColumn="code"
        schema={schema}
      />,
    );

    expect(setColumnsCalls.length).toBeGreaterThan(0);
    const latestCols = setColumnsCalls[setColumnsCalls.length - 1];
    const updatedIndexCol = latestCols.find((c) => c.field === 'code');
    expect(updatedIndexCol.editable(mockCell)).toBe(true);
  });
});
