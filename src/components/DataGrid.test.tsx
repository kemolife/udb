import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { DataEditorProps, EditableGridCell } from '@glideapps/glide-data-grid';
import { expect, it, vi } from 'vitest';
import { columnMeta } from '../lib/columns';
import type { Cell, TableStructure } from '../lib/types';
import DataGrid from './DataGrid';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// the grid draws on a canvas: the test calls what the library calls
let editor: DataEditorProps;
vi.mock('@glideapps/glide-data-grid', async (original) => {
  const { forwardRef } = await import('react');
  return {
    ...(await original<object>()),
    DataEditor: forwardRef((props: DataEditorProps, _ref) => {
      editor = props;
      return null;
    }),
  };
});

it('Delete and paste do not touch binary cells or rows marked for deletion', () => {
  // jsdom has no canvas: text widths do not matter here
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 10 }) } as never);
  const column = (name: string, dataType: string) => ({ name, dataType, nullable: true, defaultValue: null, primaryKey: false, autoIncrement: false, comment: null });
  const structure: TableStructure = { name: 't', kind: 'table', columns: [column('pic', 'blob'), column('note', 'text')], indexes: [], foreignKeys: [], ddl: null };
  const columns = structure.columns.map((c) => ({ name: c.name, typeName: c.dataType }));
  const rows: Cell[][] = [['0xCAFE', 'a'], ['0xCAFE', 'b'], [null, null]];
  const states = [null, 'deleted', 'inserted'] as const;
  const onEdit = vi.fn();
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(<DataGrid columns={columns} meta={columnMeta(columns, structure)} rowCount={3} getValue={(r, c) => rows[r][c]} getRowState={(r) => states[r]} editable engine="mysql" onEdit={onEdit} />));

  const edit = (col: number, row: number, data: string) => editor.onCellEdited!([col, row], { ...editor.getCellContent([col, row]), data } as EditableGridCell);
  edit(0, 0, '');
  edit(1, 1, '');
  expect(onEdit).not.toHaveBeenCalled();
  edit(1, 0, '');
  // a new row has no content to lose
  edit(0, 2, 'x');
  expect(onEdit.mock.calls).toEqual([[0, 1, ''], [2, 0, 'x']]);
  act(() => root.unmount());
});
