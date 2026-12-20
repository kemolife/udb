import { EditorView } from '@codemirror/view';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ValueEditor from './ValueEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no layout; CodeMirror measures text ranges
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

// the JSON check runs in the editor's linter, a moment after the text changes
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
const lintRuns = () => act(() => vi.advanceTimersByTime(1000));
/** what JSON.parse says about `text` */
const parseError = (text: string) => {
  try {
    JSON.parse(text);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};

function mount(props: { value: string; type?: string; readOnly?: boolean }) {
  const onApply = vi.fn();
  const onClose = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<ValueEditor name="payload" type={props.type ?? 'json'} value={props.value} readOnly={props.readOnly ?? false} onApply={onApply} onClose={onClose} />));
  const q = <T extends HTMLElement>(id: string) => host.querySelector<T>(`[data-testid="${id}"]`);
  const view = () => EditorView.findFromDOM(host.querySelector<HTMLElement>('.cm-editor')!)!;
  const type = (text: string) => act(() => view().dispatch({ changes: { from: 0, to: view().state.doc.length, insert: text } }));
  // pressed in the editor's text, as when typing
  const key = (init: KeyboardEventInit) => act(() => view().contentDOM.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })));
  return { root, q, view, type, key, onApply, onClose };
}

it('JSON: Format indents it, Apply hands the text back and closes', () => {
  const { root, q, view, onApply, onClose } = mount({ value: '{"id":1,"tags":["a"]}' });
  expect(q('value-mode-json')!.getAttribute('aria-pressed')).toBe('true');
  expect(q('value-status')!.textContent).not.toContain('valid JSON'); // not checked yet
  lintRuns();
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
  const { root, q, type, key, onApply, onClose } = mount({ value: '{"a": 1}' });
  type('{"a": }');
  lintRuns();
  expect(q('value-status')!.querySelector('.text-danger')!.textContent).toBe(parseError('{"a": }'));
  expect(q<HTMLButtonElement>('value-format')!.disabled).toBe(true);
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

it('with the focus outside the dialog, keys still do not reach the app; Escape there closes it; focus moving out comes back', () => {
  const appKeys = vi.fn();
  window.addEventListener('keydown', appKeys);
  const outside = document.createElement('button');
  document.body.append(outside);
  const { root, view, onClose } = mount({ value: 'x', type: 'text' });
  act(() => outside.focus());
  expect(view().hasFocus).toBe(true);
  for (const init of [{ key: 'r', metaKey: true }, { key: 'f', metaKey: true }])
    act(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })));
  expect(appKeys).not.toHaveBeenCalled();
  act(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
  expect(onClose).toHaveBeenCalled();
  window.removeEventListener('keydown', appKeys);
  outside.remove();
  act(() => root.unmount());
});

it('a refused Apply keeps the editor open with the text and says why', () => {
  const { root, q, view, type, onApply, onClose } = mount({ value: 'a', type: 'text' });
  onApply.mockReturnValue('Not applied: not allowed');
  type('b');
  act(() => q('value-apply')!.click());
  expect(onClose).not.toHaveBeenCalled();
  expect(q('value-refused')!.textContent).toBe('Not applied: not allowed');
  expect(view().state.doc.toString()).toBe('b');
  type('bc');
  expect(q('value-refused')).toBeNull();
  act(() => root.unmount());
});
