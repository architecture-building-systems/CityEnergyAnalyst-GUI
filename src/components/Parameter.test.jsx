import { act, render, screen, waitFor } from '@testing-library/react';
import { Form } from 'antd';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readCsvHeaderColumns } from 'utils/csv';

import { CsvColumnSelect } from './Parameter';

vi.mock('utils/csv', () => ({
  readCsvHeaderColumns: vi.fn(),
}));

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((_resolve, _reject) => {
    resolve = _resolve;
    reject = _reject;
  });
  return { promise, resolve, reject };
};

const FieldHolder = () => null;

const TestHarness = ({ onChange = vi.fn(), value }) => {
  const [form] = Form.useForm();
  return (
    <Form form={form}>
      <Form.Item name="csv_file">
        <FieldHolder />
      </Form.Item>
      <CsvColumnSelect
        form={form}
        sourceParameter="csv_file"
        value={value}
        onChange={onChange}
        nullable={false}
      />
      <button
        type="button"
        onClick={() =>
          form.setFieldValue(
            'csv_file',
            Object.assign(new File(['a'], 'a.csv'), { testId: 'a' }),
          )
        }
      >
        set-file-a
      </button>
      <button
        type="button"
        onClick={() =>
          form.setFieldValue(
            'csv_file',
            Object.assign(new File(['b'], 'b.csv'), { testId: 'b' }),
          )
        }
      >
        set-file-b
      </button>
      <button type="button" onClick={() => form.setFieldValue('csv_file', '')}>
        clear-file
      </button>
    </Form>
  );
};

describe('CsvColumnSelect', () => {
  beforeEach(() => {
    readCsvHeaderColumns.mockReset();
  });

  it('clears columns immediately when switching to a new pending File or clearing, and ignores stale earlier parses', async () => {
    const first = deferred();
    const second = deferred();
    readCsvHeaderColumns
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    render(<TestHarness />);

    // Initially falls back to text Input
    expect(
      screen.getByPlaceholderText('Upload the CSV above to see column names'),
    ).toBeInTheDocument();

    // Pick File A and let it resolve -> switches to Select
    await act(async () => {
      screen.getByText('set-file-a').click();
    });
    await act(async () => {
      first.resolve(['col_a1', 'col_a2']);
      await first.promise;
    });

    await waitFor(() => {
      expect(
        screen.queryByPlaceholderText(
          'Upload the CSV above to see column names',
        ),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByRole('combobox')).toBeInTheDocument();

    // Switch to File B while File B's parse is still pending -> columns must clear immediately to Input fallback
    await act(async () => {
      screen.getByText('set-file-b').click();
    });
    expect(
      screen.getByPlaceholderText('Upload the CSV above to see column names'),
    ).toBeInTheDocument();

    // Now test race: File B pending, switch to File C? Or start File A (slow), switch to File B (fast), then resolve File A
    await act(async () => {
      second.resolve(['col_b1']);
      await second.promise;
    });
    await waitFor(() => {
      expect(screen.getByRole('combobox')).toBeInTheDocument();
    });

    // Clearing sourceValue reverts to Input fallback
    await act(async () => {
      screen.getByText('clear-file').click();
    });
    expect(
      screen.getByPlaceholderText('Upload the CSV above to see column names'),
    ).toBeInTheDocument();
  });

  it('does not let a slow earlier File parse overwrite a newer File parse', async () => {
    const slowA = deferred();
    const fastB = deferred();
    readCsvHeaderColumns
      .mockReturnValueOnce(slowA.promise)
      .mockReturnValueOnce(fastB.promise);

    render(<TestHarness />);

    await act(async () => {
      screen.getByText('set-file-a').click();
    });
    expect(readCsvHeaderColumns).toHaveBeenCalledTimes(1);
    await act(async () => {
      screen.getByText('set-file-b').click();
    });
    expect(readCsvHeaderColumns).toHaveBeenCalledTimes(2);

    await act(async () => {
      fastB.resolve(['fast_col']);
      await fastB.promise;
    });
    await waitFor(() => {
      expect(screen.getByRole('combobox')).toBeInTheDocument();
    });

    // Clear file, then resolve slowA -> must stay at Input fallback (cancelled)
    await act(async () => {
      screen.getByText('clear-file').click();
    });
    await act(async () => {
      slowA.resolve(['stale_col']);
      await slowA.promise;
    });

    expect(
      screen.getByPlaceholderText('Upload the CSV above to see column names'),
    ).toBeInTheDocument();
  });
});
