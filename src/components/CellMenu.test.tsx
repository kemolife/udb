import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import CellMenu from './CellMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mount(onOpenEditor?: () => void) {
  const onClose = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const noop = () => {};
  act(() =>
    root.render(
      <CellMenu x={10} y={10} column="body" value="text" row={{ body: 'text' }} editable canSetNull foreignKey={null} onFilter={noop} onOpenRelated={noop} onOpenEditor={onOpenEditor} onSetNull={noop} onDeleteRow={noop} onClose={onClose} />,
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
