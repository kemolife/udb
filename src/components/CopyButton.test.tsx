import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useApp } from '../store/app';
import CopyButton, { CopyRowsMenu } from './CopyButton';
import RowPanel from './RowPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const writeText = vi.fn();
const q = (id: string) => document.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
const press = (el: HTMLElement) =>
  act(async () => {
    el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    el.click();
  });

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

it('copies and says so; a refused clipboard shows an error', async () => {
  const toast = vi.fn();
  useApp.setState({ toast });
  act(() => root.render(<CopyButton label="Copy it" text={() => 'x'} testId="b" />));
  await press(q('b')!);
  expect(writeText).toHaveBeenCalledWith('x');
  expect(q('b')!.title).toBe('Copied');
  writeText.mockRejectedValue(new Error('no'));
  await press(q('b')!);
  expect(toast).toHaveBeenCalledWith('Could not copy to the clipboard.', 'error');
});

it('the rows menu says what it copies, copies the picked format and toggles', async () => {
  act(() => root.render(<CopyRowsMenu what="2 selected rows" disabled={false} text={(f) => `as ${f}`} />));
  await press(q('copy-rows')!);
  expect(q('copy-rows-menu')!.textContent).toContain('Copy 2 selected rows as');
  await press(q('copy-rows')!);
  expect(q('copy-rows-menu')).toBeNull();
  await press(q('copy-rows')!);
  await press([...q('copy-rows-menu')!.querySelectorAll('button')].find((b) => b.textContent === 'JSON')!);
  expect(writeText).toHaveBeenCalledWith('as json');
  expect(q('copy-rows-menu')).toBeNull();
});

it('row details: copies one field or the whole row; a NULL field has no button', async () => {
  const values = [7, null, 'hi'];
  act(() =>
    root.render(
      <RowPanel
        columns={['id', 'gone', 'note'].map((name) => ({ name, typeName: 'text' }))}
        structure={null}
        row={0}
        selectedCount={1}
        getValue={(_, c) => values[c]}
        rowState={null}
        editable={false}
        engine="mysql"
        onChange={() => {}}
        onOpenEditor={() => {}}
        isEdited={() => false}
        rowLabel={null}
        pending={0}
        onSave={() => {}}
        onDiscard={() => {}}
      />,
    ),
  );
  const fields = [...document.querySelectorAll<HTMLButtonElement>('[data-testid="field-copy"]')];
  expect(fields.map((b) => b.getAttribute('aria-label'))).toEqual(['Copy id value', 'Copy note value']);
  expect(fields.map((b) => b.title)).toEqual(['Copy value', 'Copy value']);
  await press(fields[1]);
  expect(writeText).toHaveBeenLastCalledWith('hi');
  await press(q('copy-row')!);
  expect(JSON.parse(writeText.mock.lastCall![0])).toEqual({ id: 7, gone: null, note: 'hi' });
});
