import { GridCellKind, type Theme } from '@glideapps/glide-data-grid';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { GridRowsVersion, enumCellRenderer, isEnumCell, onChevron, type EnumCell } from './enumCell';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView ??= () => {};

const cell = (value: string | null, multiple = false): EnumCell => ({
  kind: GridCellKind.Custom,
  data: { kind: 'enum-cell', value, display: value ?? '—', choices: { values: ['no', 'yes', 'maybe'], multiple }, hot: false },
  copyData: value ?? '',
  allowOverlay: true,
});

let cleanup: (() => void) | null = null;
afterEach(() => {
  cleanup?.();
  cleanup = null;
});

function openEditor(value: EnumCell, rows: unknown = 1) {
  const editor = enumCellRenderer.provideEditor!(value);
  const Editor = (editor as { editor: React.FC<Record<string, unknown>> }).editor;
  const onChange = vi.fn();
  const onFinishedEditing = vi.fn();
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const render = (v: EnumCell, r: unknown) =>
    act(() =>
      root.render(
        <GridRowsVersion.Provider value={r}>
          <Editor value={v} onChange={onChange} onFinishedEditing={onFinishedEditing} target={{ x: 10, y: 10, width: 100, height: 28 }} isHighlighted={false} forceEditMode={false} theme={{} as Theme} />
        </GridRowsVersion.Provider>,
      ),
    );
  render(value, rows);
  cleanup = () => {
    act(() => root.unmount());
    host.remove();
  };
  const option = (i: number) => document.querySelector<HTMLElement>(`[role=option][data-index="${i}"]`)!;
  const list = () => document.querySelector<HTMLElement>('[role=listbox]')!;
  return { onChange, onFinishedEditing, option, list, render };
}

it('one value: a pick finishes the edit with it, once', () => {
  const e = openEditor(cell('no'));
  act(() => e.option(1).click());
  expect(e.onFinishedEditing).toHaveBeenCalledTimes(1);
  const [edited, move] = e.onFinishedEditing.mock.calls[0];
  expect(isEnumCell(edited) && edited.data.value).toBe('yes');
  expect(move).toEqual([0, 0]);
});

it('SET: ticks go to the overlay; Esc drops them, a click outside keeps them', () => {
  const e = openEditor(cell('no', true));
  act(() => e.option(2).click());
  expect(e.onChange.mock.calls[0][0].data.value).toBe('no,maybe');
  expect(e.onFinishedEditing).not.toHaveBeenCalled();
  act(() => void e.list().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(e.onFinishedEditing).toHaveBeenLastCalledWith(undefined, [0, 0]);

  cleanup?.();
  const kept = openEditor(cell('no,maybe', true));
  act(() => document.querySelector<HTMLElement>('[data-testid=popup-backdrop]')!.click());
  expect(kept.onFinishedEditing.mock.calls[0][0].data.value).toBe('no,maybe');
});

it('a reload of the rows closes the menu without an edit', () => {
  const e = openEditor(cell('no'), 'rows-1');
  e.render(cell('no'), 'rows-2');
  expect(e.onFinishedEditing).toHaveBeenCalledWith(undefined, [0, 0]);
});

it('a typed key starts on the first matching value', () => {
  const editor = enumCellRenderer.provideEditor!(cell(null));
  const Editor = (editor as { editor: React.FC<Record<string, unknown>> }).editor;
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  act(() => root.render(<Editor value={cell(null)} onChange={vi.fn()} onFinishedEditing={vi.fn()} target={{ x: 0, y: 0, width: 100, height: 28 }} initialValue="m" />));
  cleanup = () => {
    act(() => root.unmount());
    host.remove();
  };
  const list = document.querySelector<HTMLElement>('[role=listbox]')!;
  expect(list.getAttribute('aria-activedescendant')).toBe(document.querySelector('[data-index="2"]')!.id);
});

it('paste and Delete edit it like text; the ⌄ is the right edge', () => {
  expect(enumCellRenderer.onPaste!('yes', cell('no').data)).toMatchObject({ value: 'yes', display: 'yes' });
  expect(enumCellRenderer.onDelete!(cell('no'))!.data.value).toBe('');
  expect(onChevron(90, 100)).toBe(true);
  expect(onChevron(40, 100)).toBe(false);
});
