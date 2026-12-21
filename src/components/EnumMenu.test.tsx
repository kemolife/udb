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
  // the form around the field (Enter = Apply)
  const formKeys = vi.fn();
  const render = (value: string) =>
    act(() =>
      root.render(
        <div onKeyDown={formKeys}>
          <EnumMenu options={options} onChange={onChange} ariaLabel="Value" {...props} value={value} />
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
  const backdrop = () => document.querySelector<HTMLElement>('[data-testid=popup-backdrop]');
  const key = (el: Element, k: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })));
  return { host, outside, button, list, option, backdrop, key, onChange, formKeys, render };
}

it('lists the values with a check on the chosen one; a click picks and closes', () => {
  const m = mount({ value: 'paid' });
  expect(m.button.textContent).toBe('paid');
  act(() => m.button.click());
  expect(m.button.getAttribute('aria-expanded')).toBe('true');
  const opts = [...document.querySelectorAll('[role=option]')];
  expect(opts.map((o) => o.textContent)).toEqual(options);
  expect(opts.map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false', 'false']);
  act(() => m.option(2).click());
  expect(m.onChange).toHaveBeenCalledWith('shipped');
  expect(m.list()).toBeNull();
  expect(m.backdrop()).toBeNull();
});

it('aria: the cursor is the active descendant, aria-selected marks the chosen values', () => {
  const m = mount({ value: 'paid' });
  m.key(m.button, 'ArrowDown');
  const list = m.list()!;
  expect(list.getAttribute('aria-activedescendant')).toBe(m.option(1).id);
  m.key(list, 'ArrowDown');
  expect(list.getAttribute('aria-activedescendant')).toBe(m.option(2).id);
  expect(m.option(2).getAttribute('aria-selected')).toBe('false');
  expect(m.option(1).getAttribute('aria-selected')).toBe('true');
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

it('while open a backdrop covers the window: it does not scroll, the list itself does', () => {
  const m = mount();
  const wheel = (el: Element) => {
    const e = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    return e;
  };
  expect(m.backdrop()).toBeNull();
  act(() => m.button.click());
  expect(wheel(m.backdrop()!).defaultPrevented).toBe(true);
  expect(wheel(m.option(0)).defaultPrevented).toBe(false);
  // the grid's own editor ignores clicks on both
  expect(m.backdrop()!.classList.contains('click-outside-ignore')).toBe(true);
  expect(m.list()!.classList.contains('click-outside-ignore')).toBe(true);
  m.key(m.list()!, 'Escape');
  expect(m.backdrop()).toBeNull();
});

it('a window resize closes it (its position would be stale)', () => {
  const m = mount();
  act(() => m.button.click());
  act(() => void window.dispatchEvent(new Event('resize')));
  expect(m.list()).toBeNull();
});

it('a click outside lands on the backdrop and only closes the menu', () => {
  const m = mount({ value: 'paid' });
  act(() => m.button.click());
  const backdrop = m.backdrop()!;
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  act(() => void backdrop.dispatchEvent(down));
  // the focus stays in the menu until the click
  expect(down.defaultPrevented).toBe(true);
  expect(m.list()).not.toBeNull();
  act(() => backdrop.click());
  expect(m.list()).toBeNull();
  expect(m.backdrop()).toBeNull();
  expect(m.onChange).not.toHaveBeenCalled();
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

it('NULL / DEFAULT: Enter on one sets it, also in a multiple choice, and closes the menu', () => {
  const onSpecial = vi.fn();
  const m = mount({ value: 'new, paid', multiple: true, specials: ['null', 'default'], special: null, onSpecial });
  m.key(m.button, 'ArrowDown');
  const list = m.list()!;
  m.key(list, 'End');
  expect(list.getAttribute('aria-activedescendant')).toBe(m.option(5).id);
  m.key(list, 'Enter');
  expect(onSpecial).toHaveBeenCalledWith('default');
  expect(m.onChange).not.toHaveBeenCalled();
  expect(m.list()).toBeNull();
});

it('when the value is NULL, NULL is checked and no value is', () => {
  const m = mount({ value: '', specials: ['null'], special: 'null' });
  act(() => m.button.click());
  const rows = [...document.querySelectorAll('[role=option]')];
  expect(rows.map((r) => r.getAttribute('aria-selected'))).toEqual(['false', 'false', 'false', 'false', 'true']);
});
