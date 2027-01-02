# Database Editor

Edits a scenario's database tables in the browser and saves them together. See [DATA_FORMAT.md](./DATA_FORMAT.md) for the JSON returned by `/inputs/databases`, with example `dataKey`s.

- `stores/databaseEditorStore.js` - data, schema, change tracking, and every read and write
- `components/dataset/table-dataset.jsx` - `TableGroupDataset` (one table per component) and `TableDataset` (one table with its row buttons)

## Nested tables

Tables under `ARCHETYPES > USE` and `COMPONENTS > CONVERSION` are nested: the last element of `dataKey` names a component (`ACH1`, `OFFICE`), often holding an array of rows. Most store and row bugs come from treating them like regular tables.

### DO: Split off the component name before looking up data

`getNestedValue` lowercases keys, but component names are case-sensitive:

```javascript
let _dataKey = dataKey;
let _index;
if (
  arrayStartsWith(_dataKey, ['ARCHETYPES', 'USE']) ||
  arrayStartsWith(_dataKey, ['COMPONENTS', 'CONVERSION'])
) {
  _dataKey = dataKey.slice(0, -1);
  _index = dataKey[dataKey.length - 1];
}
const table = getNestedValue(state.data, _dataKey);
const rows = _index !== undefined ? table?.[_index] : table;
```

Every store action that changes rows needs this.

### DO: Identify nested rows by position

Rows of one component share the same `code`, so an index value matches all of them.

- **Delete:** pass `row.getPosition()` numbers for nested tables and index values for regular ones. `deleteDatabaseRows` treats all-number input as positions.
- **Edit:** pass `position` as the last argument of `updateDatabaseData`.

### DO: Handle a missing schema

A nested `dataKey` often has no schema of its own. `TableGroupDataset` reads it once for the parent and passes it down. Where it can still be undefined, take the columns from the first row, as `AddRowButton` does.

## Changing data

- Update the store with Immer's `produce`, or edit a `structuredClone`. A shallow copy still holds frozen objects and throws "object is not extensible".
- Give Tabulator an array, and a `structuredClone` of it, because it mutates its data. An object causes "data.slice is not a function".
- `addDatabaseRow` inserts at the top, so new rows are visible without scrolling. Row order is also the order in the saved CSV.

### DO: Record every change with the full `dataKey`

Include the component name, or the changes list cannot show it:

```javascript
{
  action: 'update', // or 'create', 'duplicate', 'delete'
  dataKey: ['COMPONENTS', 'CONVERSION', 'absorption_chillers', 'ACH1'],
  index: 0, // row position if nested ('position_0' when deleting), else index value
  field: 'type',
  oldValue: 'single',
  value: 'double',
}
```

## Cells that are not editable

- **Index column:** only rows added since the last save can be renamed, through `renameDatabaseRowIndex`. Other tables may refer to saved names.
- **Derived envelope columns:** locked while the row has material layers, because the backend calculates them on save. `DERIVED_ENVELOPE_COLUMNS` mirrors the backend's list.
- **Demo mode:** everything is read-only. Set `editable` on each column, since this Tabulator version has no option for the whole table.

Tabulator reads column definitions once, when the table is created. Read changing state inside the callback with `useDatabaseEditorStore.getState()`.
