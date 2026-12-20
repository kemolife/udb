import { GridCellKind } from '@glideapps/glide-data-grid';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { EnumCellEditor, type EnumTextCell } from './EnumCellEditor';
import { currentIndex, enumItems, startIndex } from './EnumList';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no layout
Element.prototype.scrollIntoView ??= () => {};

const choices = ['online', 'offline', 'deleted'];
const cell: EnumTextCell = { kind: GridCellKind.Text, data: 'online', displayData: 'online', allowOverlay: true, enumChoices: choices };

function mount(initialValue?: string, value: EnumTextCell = cell) {
  const onFinishedEditing = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const Editor = EnumCellEditor;
  act(() =>
    root.render(
      <Editor value={value} initialValue={initialValue} onFinishedEditing={onFinishedEditing} onChange={() => {}} isHighlighted={false} target={{ x: 0, y: 0, width: 100, height: 28 }} forceEditMode={false} theme={{} as never} />,
    ),
  );
  const list = document.querySelector<HTMLElement>('[data-testid="enum-cell-editor"]')!;
  const key = (k: string) => act(() => list.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })));
  const active = () => list.querySelector('[aria-selected="true"]')?.textContent;
  return { host, root, list, key, active, onFinishedEditing };
}

describe('enum cell editor', () => {
  it('starts on the typed letter, else on the current value', () => {
    const items = enumItems(choices);
    const at = (data: string, typed?: string) => startIndex(items, currentIndex(items, { value: data }), typed);
    expect(at('offline')).toBe(1);
    expect(at('offline', 'd')).toBe(2);
    expect(at('nope')).toBe(0);
  });

  it('lists the values; arrows move and Enter picks and moves down', () => {
    const { list, key, active, onFinishedEditing, root } = mount();
    expect(list.querySelectorAll('[role="option"]')).toHaveLength(3);
    expect(active()).toContain('online');
    key('ArrowDown');
    key('ArrowDown');
    key('ArrowDown');
    expect(active()).toContain('deleted');
    key('Enter');
    expect(onFinishedEditing).toHaveBeenCalledWith(expect.objectContaining({ data: 'deleted', displayData: 'deleted' }), [0, 1]);
    act(() => root.unmount());
  });

  it('typing jumps to a value and a click picks it', () => {
    const { list, key, active, onFinishedEditing, root } = mount();
    key('o');
    expect(active()).toContain('offline');
    act(() => (list.querySelectorAll<HTMLElement>('[role="option"]')[2]).click());
    expect(onFinishedEditing).toHaveBeenCalledWith(expect.objectContaining({ data: 'deleted' }), [0, 0]);
    act(() => root.unmount());
  });

  it('offers NULL and DEFAULT after a line; a NULL cell starts on NULL', () => {
    const nullCell: EnumTextCell = { ...cell, data: '', displayData: '', enumSpecials: ['null', 'default'], enumCurrent: 'null' };
    const { list, key, active, onFinishedEditing, root } = mount(undefined, nullCell);
    const labels = [...list.querySelectorAll('[role="option"]')].map((o) => o.textContent);
    expect(labels).toEqual(['online', 'offline', 'deleted', '✓NULL', 'DEFAULT']);
    expect(list.querySelectorAll('[role="separator"]')).toHaveLength(1);
    expect(active()).toContain('NULL');
    key('ArrowDown');
    key('Enter');
    expect(onFinishedEditing).toHaveBeenCalledWith(expect.objectContaining({ enumPicked: 'default' }), [0, 1]);
    act(() => root.unmount());
  });

  it('leaves NULL and DEFAULT out when the column does not allow them', () => {
    const { list, root } = mount();
    expect(list.textContent).not.toContain('NULL');
    expect(list.querySelector('[role="separator"]')).toBeNull();
    act(() => root.unmount());
  });
});
