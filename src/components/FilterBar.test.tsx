import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import FilterBar from './FilterBar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView ??= () => {};

let cleanup: (() => void) | null = null;
afterEach(() => {
  cleanup?.();
  cleanup = null;
});

function mount() {
  localStorage.clear();
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const onRulesChange = vi.fn();
  act(() =>
    root.render(
      <FilterBar
        engine="mysql"
        columns={[{ name: 'status', type: "enum('new','paid')" }]}
        rules={[]}
        onRulesChange={onRulesChange}
        sort={[]}
        onSortChange={vi.fn()}
        mode="chips"
        onModeChange={vi.fn()}
        sqlText=""
        onSqlTextChange={vi.fn()}
        onSqlApply={vi.fn()}
        onSqlClear={vi.fn()}
        usageKey="c/db/orders"
      />,
    ),
  );
  cleanup = () => {
    act(() => root.unmount());
    host.remove();
  };
  const q = (sel: string) => document.querySelector<HTMLElement>(sel);
  const editor = () => q('[data-testid=rule-editor]');
  const openEditor = () => act(() => q('[data-testid=add-filter]')!.click());
  const openMenu = () => act(() => q('[data-testid=enum-menu]')!.click());
  const list = () => q('[role=listbox][data-testid=enum-list]');
  const key = (el: Element, k: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })));
  const outsideClick = () => act(() => void document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
  return { q, editor, openEditor, openMenu, list, key, outsideClick, onRulesChange };
}

const routes: [string, (m: ReturnType<typeof mount>) => void][] = [
  ['a pick', (m) => act(() => m.q('[role=option][data-index="1"]')!.click())],
  ['Esc', (m) => m.key(m.list()!, 'Escape')],
  ['a click outside', (m) => act(() => m.q('[data-testid=popup-backdrop]')!.click())],
  ['Tab', (m) => m.key(m.list()!, 'Tab')],
  ['window blur', () => act(() => void window.dispatchEvent(new Event('blur')))],
];

it.each(routes)('after the value menu closes by %s, the filter popover still closes on a click outside', (_, close) => {
  const m = mount();
  m.openEditor();
  m.openMenu();
  expect(m.list()).not.toBeNull();
  // while the menu is open, the popover ignores clicks, scrolling and Esc
  m.outsideClick();
  act(() => void document.body.dispatchEvent(new Event('wheel', { bubbles: true })));
  expect(m.editor()).not.toBeNull();
  close(m);
  expect(m.list()).toBeNull();
  expect(m.editor()).not.toBeNull();
  m.outsideClick();
  expect(m.editor()).toBeNull();
});

it('Esc in the menu closes only the menu; the next Esc closes the popover', () => {
  const m = mount();
  m.openEditor();
  m.openMenu();
  m.key(m.list()!, 'Escape');
  expect(m.editor()).not.toBeNull();
  act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  expect(m.editor()).toBeNull();
});

it('a picked value goes into the filter', () => {
  const m = mount();
  m.openEditor();
  m.openMenu();
  act(() => m.q('[role=option][data-index="1"]')!.click());
  act(() => m.q('[data-testid=apply-rule]')!.click());
  expect(m.onRulesChange).toHaveBeenCalledWith([expect.objectContaining({ column: 'status', op: '=', value: 'paid' })]);
});
