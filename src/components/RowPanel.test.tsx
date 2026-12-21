import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { Cell, ColumnInfo, TableStructure } from '../lib/types';
import RowPanel from './RowPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no layout; CodeMirror measures text ranges
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

const col = (name: string, dataType: string): ColumnInfo => ({ name, dataType, nullable: true, defaultValue: null, primaryKey: false, autoIncrement: false, comment: null });

it('text and JSON fields open in the value editor; Apply changes the field; ENUM, SET and binary fields have no editor', () => {
  const columns = [col('payload', 'json'), col('notes', 'longtext'), col('hash', 'blob'), col('status', "enum('a','b')"), col('tags', "set('x','y')"), col('n', 'int')];
  const structure: TableStructure = { name: 't', kind: 'table', columns, indexes: [], foreignKeys: [], ddl: null };
  const values: Cell[] = ['{"a":1}', 'long text', '0xCAFE', 'a', 'x', 1];
  const onChange = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <RowPanel
        columns={columns.map((c) => ({ name: c.name, typeName: c.dataType }))}
        structure={structure}
        row={0}
        selectedCount={1}
        getValue={(_, c) => values[c]}
        rowState={null}
        editable
        engine="mysql"
        onChange={onChange}
        isEdited={() => false}
        rowLabel="id 1"
        pending={0}
        onSave={() => {}}
        onDiscard={() => {}}
      />,
    ),
  );
  const expand = host.querySelectorAll<HTMLButtonElement>('[data-testid="field-expand"]');
  expect([...expand].map((b) => b.getAttribute('aria-label'))).toEqual(['Open payload in editor', 'Open notes in editor']);
  act(() => expand[0].click());
  const editor = () => document.querySelector('[data-testid="value-editor"]');
  expect(editor()).not.toBeNull();
  act(() => document.querySelector<HTMLButtonElement>('[data-testid="value-format"]')!.click());
  act(() => document.querySelector<HTMLButtonElement>('[data-testid="value-apply"]')!.click());
  expect(onChange).toHaveBeenCalledWith(0, '{\n  "a": 1\n}');
  expect(editor()).toBeNull();
  act(() => root.unmount());
  host.remove();
});
