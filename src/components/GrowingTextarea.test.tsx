import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import GrowingTextarea, { linesHeight } from './GrowingTextarea';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => vi.unstubAllGlobals());

it('grows to the scroller it got a render late, and refits when the scroller height it is given changes', () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const scroller = document.createElement('div');
  let boxHeight = 500;
  const host = document.createElement('div');
  const root = createRoot(host);
  const render = (box: HTMLElement | null, value = 'a long value') =>
    act(() => root.render(<GrowingTextarea value={value} scroller={box && { el: box, height: boxHeight }} onChange={() => {}} />));

  render(null, '');
  const el = host.querySelector('textarea')!;
  Object.defineProperty(el, 'scrollHeight', { get: () => 2000 });
  render(null);
  expect(el.style.height).toBe(`${linesHeight(12, 0)}px`); // jsdom computes no padding or border

  render(scroller);
  expect(el.style.height).toBe('488px');

  // e.g. the find bar opening above the fields: the panel passes the new height
  boxHeight = 400;
  render(scroller);
  expect(el.style.height).toBe('388px');
  act(() => root.unmount());
});

it('skips the measure when only the panel height changes and the text fits under both', () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const box = document.createElement('div');
  const host = document.createElement('div');
  const root = createRoot(host);
  const render = (height: number, value = 'short') =>
    act(() => root.render(<GrowingTextarea value={value} scroller={{ el: box, height }} onChange={() => {}} />));
  render(500, '');
  const el = host.querySelector('textarea')!;
  const measures = vi.fn(() => 100);
  Object.defineProperty(el, 'scrollHeight', { get: measures });

  render(500);
  expect(el.style.height).toBe('100px');
  expect(measures).toHaveBeenCalledTimes(1);

  render(400); // fits under 488 and 388: no measure
  render(600);
  expect(measures).toHaveBeenCalledTimes(1);
  expect(el.style.height).toBe('100px');

  render(90); // now under the cap: it measures and is cut to it
  expect(measures).toHaveBeenCalledTimes(2);
  expect(el.style.height).toBe(`${90 - 12}px`);
  act(() => root.unmount());
});
