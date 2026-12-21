import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { useDismiss, type DismissReason } from './useDismiss';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let cleanup: (() => void) | null = null;
afterEach(() => cleanup?.());

function mount(onClose: (r: DismissReason) => void, closeOnBlur: boolean) {
  function Popover() {
    const ref = useRef<HTMLDivElement>(null);
    useDismiss(ref, onClose, true, closeOnBlur);
    return <div ref={ref} id="inside" />;
  }
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  act(() => root.render(<Popover />));
  cleanup = () => {
    act(() => root.unmount());
    host.remove();
  };
}

it('a form stays open when the window loses focus (switching apps to copy a value)', () => {
  const onClose = vi.fn();
  mount(onClose, false);
  window.dispatchEvent(new Event('blur'));
  expect(onClose).not.toHaveBeenCalled();
  document.getElementById('inside')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(onClose).not.toHaveBeenCalled();
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(onClose).toHaveBeenCalledWith('outside');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(onClose).toHaveBeenLastCalledWith('escape');
});

it('menus still close on window blur', () => {
  const onClose = vi.fn();
  mount(onClose, true);
  window.dispatchEvent(new Event('blur'));
  expect(onClose).toHaveBeenCalledWith('blur');
});

it('only the topmost popup reacts; the one below reacts again once it closes', () => {
  const outer = vi.fn();
  const inner = vi.fn();
  function Inner() {
    const ref = useRef<HTMLDivElement>(null);
    useDismiss(ref, inner, true, true, true);
    return <div ref={ref} id="inner" />;
  }
  function Outer({ menu }: { menu: boolean }) {
    const ref = useRef<HTMLDivElement>(null);
    useDismiss(ref, outer, true, false);
    return <div ref={ref}>{menu && <Inner />}</div>;
  }
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  // the popover opens first, then the menu inside it (popups are stacked in the order they open)
  act(() => root.render(<Outer menu={false} />));
  act(() => root.render(<Outer menu />));
  cleanup = () => {
    act(() => root.unmount());
    host.remove();
  };
  const backdrop = () => document.querySelector<HTMLElement>('[data-testid=popup-backdrop]');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  document.body.dispatchEvent(new Event('wheel', { bubbles: true }));
  backdrop()!.click();
  expect(inner.mock.calls.map((c) => c[0])).toEqual(['escape', 'outside']);
  expect(outer).not.toHaveBeenCalled();
  // a new onClose on re-render keeps the inner popup on top
  act(() => root.render(<Outer menu />));
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(outer).not.toHaveBeenCalled();
  act(() => root.render(<Outer menu={false} />));
  expect(backdrop()).toBeNull();
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(outer).toHaveBeenCalledWith('outside');
});
