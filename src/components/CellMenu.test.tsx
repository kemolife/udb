import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import CellMenu from './CellMenu';
import type { Cell } from '../lib/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mount(onOpenEditor?: () => void, value: Cell = 'text') {
  const onClose = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const noop = () => {};
  act(() =>
    root.render(
      <CellMenu x={10} y={10} column="body" value={value} row={{ body: value }} editable foreignKey={null} onFilter={noop} onOpenRelated={noop} onOpenEditor={onOpenEditor} onSetNull={noop} onDeleteRow={noop} onClose={onClose} />,
    ),
  );
  const items = () => [...document.querySelectorAll<HTMLButtonElement>('[data-testid="cell-menu"] button')];
  return { root, items, onClose };
}

it('"Open in editor…" comes first when the column can open in the editor, and closes the menu', () => {
  const open = vi.fn();
  const { root, items, onClose } = mount(open);
  expect(items()[0].textContent).toBe('Open in editor…');
  act(() => items()[0].click());
  expect(open).toHaveBeenCalled();
  expect(onClose).toHaveBeenCalled();
  act(() => root.unmount());
});

it('no "Open in editor…" for other columns', () => {
  const { root, items } = mount();
  expect(items().map((b) => b.textContent)).not.toContain('Open in editor…');
  act(() => root.unmount());
});

it('no filter by value on a binary preview: it is only the first bytes, as text', () => {
  const { root, items } = mount(undefined, { $preview: '0xCAFE', complete: true });
  const labels = items().map((b) => b.textContent);
  expect(labels.some((l) => l?.startsWith('Filter:'))).toBe(false);
  expect(labels).toContain('Copy value');
  act(() => root.unmount());
});
