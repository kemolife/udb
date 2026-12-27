import { EditorView } from '@codemirror/view';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { jsonError, lineBreaks, sameCell } from '../lib/fieldValues';
import type { Cell, Engine } from '../lib/types';
import { useDismiss } from '../lib/useDismiss';
import ValueEditor from './ValueEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no layout; CodeMirror measures text ranges
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

function mount(props: { value: Cell; type?: string; engine?: Engine; readOnly?: boolean; nullable?: boolean }) {
  const onApply = vi.fn();
  const onClose = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const render = (value: Cell) =>
    act(() =>
      root.render(
        <ValueEditor name="payload" type={props.type ?? 'json'} engine={props.engine ?? 'mysql'} value={value} nullable={props.nullable ?? false} readOnly={props.readOnly ?? false} onApply={onApply} onClose={onClose} />,
      ),
    );
  render(props.value);
  // the editor portals itself to the body
  const dialog = () => document.querySelector<HTMLElement>('[data-testid="value-editor"]')!;
  const q = <T extends HTMLElement>(id: string) => dialog().querySelector<T>(`[data-testid="${id}"]`);
  const view = () => EditorView.findFromDOM(dialog().querySelector<HTMLElement>('.cm-editor')!)!;
  const type = (text: string) => act(() => view().dispatch({ changes: { from: 0, to: view().state.doc.length, insert: text } }));
  // pressed in the editor's text, as when typing
  const key = (init: KeyboardEventInit) => act(() => view().contentDOM.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })));
  return { root, q, view, type, key, render, onApply, onClose };
}

it('JSON: Format indents it, Apply hands the text back and closes', () => {
  const { root, q, view, onApply, onClose } = mount({ value: '{"id":1,"tags":["a"]}' });
  expect(q('value-mode-json')!.getAttribute('aria-pressed')).toBe('true');
  expect(q('value-status')!.textContent).toContain('valid JSON');
  expect(q<HTMLButtonElement>('value-apply')!.disabled).toBe(true);
  act(() => q('value-format')!.click());
  expect(view().state.doc.toString()).toBe('{\n  "id": 1,\n  "tags": [\n    "a"\n  ]\n}');
  act(() => q('value-apply')!.click());
  expect(onApply).toHaveBeenCalledWith('{\n  "id": 1,\n  "tags": [\n    "a"\n  ]\n}');
  expect(onClose).toHaveBeenCalled();
  act(() => root.unmount());
});

it('shows the JSON error; ⌘↵ applies, Escape without changes closes without applying', () => {
  const { root, q, type, key, onApply, onClose } = mount({ value: '{"a": 1}', type: 'text' });
  type('{"a": }');
  expect(q('value-status')!.querySelector('.text-danger')!.textContent).toBe(jsonError('{"a": }'));
  expect(q('value-status')!.textContent).not.toContain('· valid JSON');
  key({ key: 'Enter', metaKey: true });
  expect(onApply).toHaveBeenCalledWith('{"a": }');
  act(() => root.unmount());

  const second = mount({ value: 'plain words', type: 'text' });
  expect(second.q('value-mode-text')!.getAttribute('aria-pressed')).toBe('true');
  expect(second.q('value-format')).toBeNull();
  second.key({ key: 'Escape' });
  expect(second.onClose).toHaveBeenCalled();
  expect(second.onApply).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);
  act(() => second.root.unmount());
});

it('read only: no Apply, the text cannot change', () => {
  const { root, q, view } = mount({ value: 'fixed', type: 'text', readOnly: true });
  expect(q('value-apply')).toBeNull();
  expect(view().state.readOnly).toBe(true);
  act(() => root.unmount());
});

it('jsonError: null for valid or empty text, the parser message otherwise', () => {
  expect(jsonError('{"a":[1,2]}')).toBeNull();
  expect(jsonError('  ')).toBeNull();
  expect(jsonError('{a:1}')).toEqual(expect.any(String));
});

it('keys typed in the editor do not reach the app: ⌘R, ⌘F and ⌘S of the data tab stay out', () => {
  const appKeys = vi.fn();
  window.addEventListener('keydown', appKeys);
  const { root, key, onApply } = mount({ value: 'x', type: 'text' });
  key({ key: 'r', metaKey: true });
  key({ key: 'f', metaKey: true });
  expect(appKeys).not.toHaveBeenCalled();
  key({ key: 's', metaKey: true });
  expect(appKeys).not.toHaveBeenCalled();
  expect(onApply).not.toHaveBeenCalled(); // unchanged text: nothing to apply
  window.removeEventListener('keydown', appKeys);
  act(() => root.unmount());
});

it('NULL: kept when nothing is typed; the NULL button turns it into an empty string, and a text value into NULL', () => {
  const { root, q, key, onApply, onClose } = mount({ value: null, type: 'text', nullable: true });
  expect(q('value-null')!.getAttribute('aria-pressed')).toBe('true');
  expect(q<HTMLButtonElement>('value-apply')!.disabled).toBe(true);
  key({ key: 'Enter', metaKey: true });
  expect(onApply).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);
  act(() => root.unmount());

  const empty = mount({ value: null, type: 'text', nullable: true });
  act(() => empty.q('value-null')!.click());
  expect(empty.q('value-null')!.getAttribute('aria-pressed')).toBe('false');
  act(() => empty.q('value-apply')!.click());
  expect(empty.onApply).toHaveBeenCalledWith('');
  act(() => empty.root.unmount());

  const toNull = mount({ value: 'words', type: 'text', nullable: true });
  act(() => toNull.q('value-null')!.click());
  expect(toNull.view().state.doc.toString()).toBe('');
  act(() => toNull.q('value-apply')!.click());
  expect(toNull.onApply).toHaveBeenCalledWith(null);
  act(() => toNull.root.unmount());
});

it('typing replaces NULL or an expression; no NULL button for a NOT NULL column', () => {
  const { root, q, type, onApply } = mount({ value: { $expr: 'DEFAULT' }, type: 'text' });
  expect(q('value-expr')!.textContent).toBe('DEFAULT');
  expect(q('value-null')).toBeNull();
  type('x');
  expect(q('value-expr')!.getAttribute('aria-pressed')).toBe('false');
  act(() => q('value-apply')!.click());
  expect(onApply).toHaveBeenCalledWith('x');
  act(() => root.unmount());
});

it('compares with the value it opened with: a refresh of the row meanwhile is no change', () => {
  const { root, q, render, onApply } = mount({ value: 'old', type: 'text' });
  render('new from the database');
  expect(q<HTMLButtonElement>('value-apply')!.disabled).toBe(true);
  act(() => q('value-apply')!.click());
  expect(onApply).not.toHaveBeenCalled();
  act(() => root.unmount());
});

it('Escape outside the dialog closes the editor, not a popup under it', () => {
  const popupClose = vi.fn();
  function Popup() {
    const ref = { current: document.body };
    useDismiss(ref, popupClose);
    return null;
  }
  const host = document.createElement('div');
  document.body.append(host);
  const popup = createRoot(host);
  act(() => popup.render(<Popup />));
  const { root, onClose } = mount({ value: 'x', type: 'text' });
  act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(onClose).toHaveBeenCalled();
  expect(popupClose).not.toHaveBeenCalled();
  act(() => root.unmount());
  act(() => popup.unmount());
});

it('keys pressed with the focus outside the dialog do not reach the app either', () => {
  const appKeys = vi.fn();
  window.addEventListener('keydown', appKeys);
  const { root } = mount({ value: 'x', type: 'text' });
  const press = (key: string) => {
    const e = new KeyboardEvent('keydown', { key, metaKey: true, bubbles: true, cancelable: true });
    act(() => void document.body.dispatchEvent(e));
    return e;
  };
  expect(press('r').defaultPrevented).toBe(true);
  press('Backspace');
  press('f');
  expect(appKeys).not.toHaveBeenCalled();
  act(() => root.unmount());
  press('r');
  expect(appKeys).toHaveBeenCalledTimes(1);
  window.removeEventListener('keydown', appKeys);
});

it.each([
  ['a\r\nb\r\n', 'a\r\nb\r\nX\r\nY'],
  ['a\nb\n', 'a\nb\nX\nY'],
  ['a\r\nb\nc\rd', 'a\r\nb\nc\rdX\nY'],
])('keeps the line breaks of %j', (value, expected) => {
  const { root, q, view, onApply } = mount({ value, type: 'text' });
  expect(q<HTMLButtonElement>('value-apply')!.disabled).toBe(true);
  act(() => view().dispatch({ changes: { from: view().state.doc.length, insert: view().state.toText('X\nY') } }));
  act(() => q('value-apply')!.click());
  expect(onApply).toHaveBeenCalledWith(expected);
  act(() => root.unmount());
});

it('lineBreaks', () => {
  expect(['', 'a\nb', 'a\r\nb', 'a\r\nb\n', 'a\rb'].map(lineBreaks)).toEqual(['lf', 'lf', 'crlf', 'mixed', 'mixed']);
});

it('NULL and DEFAULT keep the typed text: turning them off brings it back', () => {
  const { root, q, view, type, onApply } = mount({ value: { $expr: 'DEFAULT' }, type: 'text', nullable: true });
  type('typed');
  act(() => q('value-null')!.click());
  expect(view().state.doc.toString()).toBe('');
  act(() => q('value-expr')!.click());
  expect(q('value-null')!.getAttribute('aria-pressed')).toBe('false');
  expect(q<HTMLButtonElement>('value-apply')!.disabled).toBe(true); // DEFAULT again: no change
  act(() => q('value-expr')!.click());
  expect(view().state.doc.toString()).toBe('typed');
  act(() => q('value-apply')!.click());
  expect(onApply).toHaveBeenCalledWith('typed');
  act(() => root.unmount());
});

it('a JSON column takes only valid JSON, also in Text mode; text and SQLite columns take anything', () => {
  const { root, q, type, key, onApply, onClose } = mount({ value: '42', type: 'jsonb', engine: 'postgres', nullable: true });
  const apply = () => q<HTMLButtonElement>('value-apply')!;
  expect(q('value-mode-json')!.getAttribute('aria-pressed')).toBe('true');
  for (const bad of ['{"a": }', ' ']) {
    type(bad);
    expect(apply().disabled).toBe(true);
    key({ key: 'Enter', metaKey: true });
  }
  act(() => q('value-mode-text')!.click());
  expect(apply().disabled).toBe(true);
  expect(q('value-status')!.querySelector('.text-danger')).not.toBeNull();
  expect(onApply).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  act(() => q('value-null')!.click());
  expect(apply().disabled).toBe(false);
  act(() => root.unmount());

  for (const props of [{ type: 'text', engine: 'postgres' as const }, { type: 'JSON', engine: 'sqlite' as const }]) {
    const free = mount({ value: '{}', ...props });
    free.type('{"a": }');
    expect(free.q<HTMLButtonElement>('value-apply')!.disabled).toBe(false);
    act(() => free.root.unmount());
  }
});

it('sameCell: NULL, expressions and text', () => {
  expect(sameCell(null, null)).toBe(true);
  expect(sameCell(null, '')).toBe(false);
  expect(sameCell({ $expr: 'DEFAULT' }, { $expr: 'DEFAULT' })).toBe(true);
  expect(sameCell({ $expr: 'DEFAULT' }, '')).toBe(false);
  expect(sameCell(1, '1')).toBe(true);
});

it('Copy takes the text as it is now, with its own line breaks, and is off for NULL', async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  const { root, q, type, onApply, onClose } = mount({ value: 'a\r\nb', type: 'text', nullable: true });
  type('a\nb\nc');
  await act(async () => q('value-copy')!.click());
  expect(writeText).toHaveBeenCalledWith('a\r\nb\r\nc');
  expect(q('value-copy')!.title).toBe('Copied');
  expect(onApply).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  act(() => q('value-null')!.click());
  expect(q<HTMLButtonElement>('value-copy')!.disabled).toBe(true);
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
