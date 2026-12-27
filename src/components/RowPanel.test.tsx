import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { Cell, ColumnInfo, TableStructure } from '../lib/types';
import RowPanel from './RowPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const col = (name: string, dataType: string): ColumnInfo => ({ name, dataType, nullable: true, defaultValue: null, primaryKey: false, autoIncrement: false, comment: null });

it('text and JSON fields have a button for the value editor; ENUM, SET and binary fields have no editor', () => {
  const columns = [col('payload', 'json'), col('notes', 'longtext'), col('hash', 'blob'), col('status', "enum('a','b')"), col('tags', "set('x','y')"), col('n', 'int')];
  const structure: TableStructure = { name: 't', kind: 'table', columns, indexes: [], foreignKeys: [], ddl: null };
  const values: Cell[] = ['{"a":1}', 'long text', '0xCAFE', 'a', 'x', 1];
  const onOpenEditor = vi.fn();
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
        onChange={() => {}}
        onOpenEditor={onOpenEditor}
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
  // `hash` shows a cut preview of the BLOB: nothing can be typed over it
  expect([...host.querySelectorAll('[data-testid="row-field"]')].map((f) => f.querySelector('input:not([type="search"]), textarea')?.hasAttribute('readonly') ?? null)).toEqual([false, false, true, null, null, false]);
  act(() => expand[1].click());
  expect(onOpenEditor).toHaveBeenCalledWith(1);
  act(() => root.unmount());
  host.remove();
});

it('a field shows its name and type above the input; copy and the editor are there, not next to the text', () => {
  const columns = [col('notes', 'longtext')];
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <RowPanel
        columns={[{ name: 'notes', typeName: 'longtext' }]}
        structure={{ name: 't', kind: 'table', columns, indexes: [], foreignKeys: [], ddl: null }}
        row={0}
        selectedCount={1}
        getValue={() => 'hello'}
        rowState={null}
        editable
        engine="mysql"
        onChange={() => {}}
        onOpenEditor={() => {}}
        isEdited={() => false}
        rowLabel="id 1"
        pending={0}
        onSave={() => {}}
        onDiscard={() => {}}
      />,
    ),
  );
  const [header, box] = host.querySelector('[data-testid="row-field"]')!.children;
  expect(header.textContent).toBe('noteslongtext');
  expect([...header.querySelectorAll('button')].map((b) => b.dataset.testid)).toEqual(['field-copy', 'field-expand']);
  expect(box.querySelector('input')!.value).toBe('hello');
  expect([...box.querySelectorAll('button')].map((b) => b.dataset.testid)).toEqual(['field-menu']);
  act(() => root.unmount());
  host.remove();
});
