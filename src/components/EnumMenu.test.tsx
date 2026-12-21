import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import EnumMenu, { menuPosition } from './EnumMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no layout
Element.prototype.scrollIntoView ??= () => {};

const options = ['new', 'paid', 'shipped', 'cancelled'];
let cleanup: (() => void) | null = null;
afterEach(() => {
  cleanup?.();
  cleanup = null;
});

function mount(props: Partial<React.ComponentProps<typeof EnumMenu>> = {}) {
  const host = document.createElement('div');
  const outside = document.createElement('div');
  document.body.append(host, outside);
  const root = createRoot(host);
  const onChange = vi.fn();
  const onOpenChange = vi.fn();
  // the form around the field (Enter = Apply)
  const formKeys = vi.fn();
  const render = (value: string) =>
    act(() =>
      root.render(
        <div onKeyDown={formKeys}>
          <EnumMenu options={options} onChange={onChange} onOpenChange={onOpenChange} ariaLabel="Value" {...props} value={value} />
        </div>,
      ),
    );
  render(props.value ?? '');
  cleanup = () => {
    act(() => root.unmount());
    host.remove();
    outside.remove();
  };
  const button = host.querySelector('button')!;
  // the open list is in a portal
  const list = () => document.querySelector<HTMLElement>('[role=listbox]');
  const option = (i: number) => document.querySelector<HTMLElement>(`[role=option][data-index="${i}"]`)!;
  const key = (el: Element, k: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })));
  return { host, outside, button, list, option, key, onChange, onOpenChange, formKeys, render };
}

it('lists the values with a check on the chosen one; a click picks and closes', () => {
  const m = mount({ value: 'paid' });
  expect(m.button.textContent).toBe('paid');
  act(() => m.button.click());
  expect(m.onOpenChange).toHaveBeenLastCalledWith(true);
  const opts = [...document.querySelectorAll('[role=option]')];
  expect(opts.map((o) => o.textContent)).toEqual(options);
  expect(opts.map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false', 'false']);
  act(() => m.option(2).click());
  expect(m.onChange).toHaveBeenCalledWith('shipped');
  expect(m.list()).toBeNull();
  expect(m.onOpenChange).toHaveBeenLastCalledWith(false);
});

it('keyboard: arrow opens on the chosen value, type-ahead jumps, Enter picks without reaching the form', () => {
  const m = mount({ value: 'new' });
  m.key(m.button, 'ArrowDown');
  const list = m.list()!;
  expect(document.activeElement).toBe(list);
  m.formKeys.mockClear();
  m.key(list, 'c');
  expect(m.option(3).className).toContain('bg-sel');
  m.key(list, 'Enter');
  expect(m.onChange).toHaveBeenCalledWith('cancelled');
  expect(m.formKeys).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(m.button);
});

it('multiple: a click toggles a value, keeps the type order and leaves the menu open', () => {
  const m = mount({ value: 'shipped', multiple: true });
  act(() => m.button.click());
  act(() => m.option(0).click());
  expect(m.onChange).toHaveBeenLastCalledWith('new, shipped');
  expect(m.list()).not.toBeNull();
  m.render('new, shipped');
  act(() => m.option(2).click());
  expect(m.onChange).toHaveBeenLastCalledWith('new');
});

it('SET values join without a space', () => {
  const m = mount({ value: 'new', multiple: true, separator: ',' });
  act(() => m.button.click());
  act(() => m.option(1).click());
  expect(m.onChange).toHaveBeenLastCalledWith('new,paid');
});

it('while open nothing outside the list scrolls; the list itself does', () => {
  const m = mount();
  const wheel = (el: Element) => {
    const e = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    return e;
  };
  expect(wheel(m.outside).defaultPrevented).toBe(false);
  act(() => m.button.click());
  expect(wheel(m.outside).defaultPrevented).toBe(true);
  expect(wheel(m.option(0)).defaultPrevented).toBe(false);
  m.key(m.list()!, 'Escape');
  expect(wheel(m.outside).defaultPrevented).toBe(false);
});

it('a click outside only closes the menu: the element under it gets no click', () => {
  const m = mount();
  const clicked = vi.fn();
  m.outside.addEventListener('click', clicked);
  act(() => m.button.click());
  act(() => {
    m.outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    m.outside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    m.outside.click();
  });
  expect(m.list()).toBeNull();
  expect(clicked).not.toHaveBeenCalled();
  // the next click goes through again
  m.outside.click();
  expect(clicked).toHaveBeenCalledTimes(1);
});

it('Esc closes only the menu, not the popover around it', () => {
  const m = mount();
  const windowEsc = vi.fn();
  window.addEventListener('keydown', windowEsc);
  act(() => m.button.click());
  m.key(m.list()!, 'Escape');
  window.removeEventListener('keydown', windowEsc);
  expect(m.list()).toBeNull();
  expect(windowEsc).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(m.button);
});

it('opens below the field, or above it near the bottom of the window', () => {
  const view = { width: 1000, height: 800 };
  expect(menuPosition({ left: 100, top: 100, bottom: 128, width: 200 }, 4, view)).toMatchObject({ top: 132, left: 100, width: 200 });
  const up = menuPosition({ left: 100, top: 760, bottom: 788, width: 200 }, 4, view);
  expect(up).toMatchObject({ bottom: 44 });
  expect(up.top).toBeUndefined();
  // keeps inside the window on the right
  expect(menuPosition({ left: 950, top: 100, bottom: 128, width: 100 }, 4, view).left).toBe(832);
});
