import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import RowPanel from './RowPanel';
import type { Cell, TableStructure } from '../lib/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no layout
Element.prototype.scrollIntoView ??= () => {};

const structure: TableStructure = {
  name: 'users',
  kind: 'table',
  columns: [{ name: 'status', dataType: "enum('online','offline')", nullable: true, defaultValue: 'online', primaryKey: false, autoIncrement: false, comment: null }],
  indexes: [],
  foreignKeys: [],
  ddl: null,
};

function mount(value: Cell) {
  const onChange = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <RowPanel
        columns={[{ name: 'status', typeName: 'enum' }]}
        structure={structure}
        row={0}
        selectedCount={1}
        getValue={() => value}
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
  const field = host.querySelector<HTMLButtonElement>('[data-testid="enum-field"]')!;
  const list = () => document.querySelector<HTMLElement>('[data-testid="enum-list"]');
  const options = () => [...(list()?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
  return { root, field, list, options, onChange };
}

it('an ENUM field opens the same list as the grid: values, then NULL and DEFAULT; a click picks', () => {
  const { root, field, list, options, onChange } = mount('online');
  expect(field.textContent).toBe('online');
  act(() => field.click());
  expect(options().map((o) => o.textContent)).toEqual(['✓online', 'offline', 'NULL', 'DEFAULT']);
  act(() => options()[1].click());
  expect(onChange).toHaveBeenCalledWith(0, 'offline');
  expect(list()).toBeNull();
  act(() => field.click());
  act(() => options()[2].click());
  expect(onChange).toHaveBeenLastCalledWith(0, null);
  act(() => root.unmount());
});

it('Escape closes the list without a change; NULL shows as a faint placeholder', () => {
  const { root, field, list, onChange } = mount(null);
  expect(field.textContent).toBe('null');
  act(() => field.click());
  act(() => list()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(list()).toBeNull();
  expect(onChange).not.toHaveBeenCalled();
  act(() => root.unmount());
});

it('the ✕ in Find field clears the search; so does Escape', () => {
  const { root } = mount('online');
  const find = document.querySelector<HTMLInputElement>('[data-testid="row-find"]')!;
  const type = (text: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(find, text);
      find.dispatchEvent(new Event('input', { bubbles: true }));
    });
  const clear = () => document.querySelector<HTMLButtonElement>('[data-testid="row-find-clear"]');
  expect(clear()).toBeNull();
  type('stat');
  act(() => clear()!.click());
  expect(find.value).toBe('');
  expect(clear()).toBeNull();
  expect(document.activeElement).toBe(find);
  type('nothing matches');
  expect(document.querySelector('[data-testid="enum-field"]')).toBeNull();
  act(() => find.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(find.value).toBe('');
  expect(document.querySelector('[data-testid="enum-field"]')).not.toBeNull();
  act(() => root.unmount());
});

it('the ⤢ of a text field asks the tab to open the value editor; binary fields have none', () => {
  const col = (name: string, dataType: string) => ({ name, dataType, nullable: true, defaultValue: null, primaryKey: false, autoIncrement: false, comment: null });
  const onChange = vi.fn();
  const onOpenEditor = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const values: Cell[] = ['{"a":1}', '0xCAFE'];
  act(() =>
    root.render(
      <RowPanel
        columns={[
          { name: 'payload', typeName: 'json' },
          { name: 'hash', typeName: 'blob' },
        ]}
        structure={{ ...structure, columns: [col('payload', 'json'), col('hash', 'blob')] }}
        row={0}
        selectedCount={1}
        getValue={(_, c) => values[c]}
        rowState={null}
        editable
        engine="mysql"
        onChange={onChange}
        isEdited={() => false}
        onOpenEditor={onOpenEditor}
        rowLabel="id 1"
        pending={0}
        onSave={() => {}}
        onDiscard={() => {}}
      />,
    ),
  );
  const expand = host.querySelectorAll<HTMLButtonElement>('[data-testid="field-expand"]');
  expect([...expand].map((b) => b.getAttribute('aria-label'))).toEqual(['Open payload in editor']);
  act(() => expand[0].click());
  expect(onOpenEditor).toHaveBeenCalledWith(0);
  expect(onChange).not.toHaveBeenCalled();
  act(() => root.unmount());
});

it('a TEXT field holding a blob preview cannot be typed over or opened in the editor; NULL still replaces it', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const onChange = vi.fn();
  act(() =>
    root.render(
      <RowPanel
        columns={[{ name: 'body', typeName: 'TEXT' }]}
        structure={{ ...structure, columns: [{ name: 'body', dataType: 'TEXT', nullable: true, defaultValue: null, primaryKey: false, autoIncrement: false, comment: null }] }}
        row={0}
        selectedCount={1}
        getValue={() => ({ $preview: '0xCAFE', complete: true })}
        rowState={null}
        editable
        engine="sqlite"
        onChange={onChange}
        isEdited={() => false}
        rowLabel="id 1"
        pending={0}
        onSave={() => {}}
        onDiscard={() => {}}
      />,
    ),
  );
  const input = host.querySelector<HTMLInputElement>('[data-testid="row-field"] input')!;
  expect(input.readOnly).toBe(true);
  expect(input.value).toBe('0xCAFE');
  expect(input.title).toMatch(/only a preview/);
  expect(host.querySelector('[data-testid="field-expand"]')).toBeNull();
  act(() => host.querySelector<HTMLButtonElement>('[data-testid="field-menu"]')!.click());
  const nullItem = [...document.querySelectorAll('button')].find((b) => b.textContent === 'NULL')!;
  act(() => nullItem.click());
  expect(onChange).toHaveBeenCalledWith(0, null);
  act(() => root.unmount());
});
