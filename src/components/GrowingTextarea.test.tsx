import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import GrowingTextarea, { linesHeight } from './GrowingTextarea';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => vi.unstubAllGlobals());

it('grows to the scroller it got a render late, and refits when the scroller changes height', () => {
  const observed = new Map<Element, () => void>();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private cb: () => void) {}
      observe(el: Element) {
        observed.set(el, this.cb);
      }
      disconnect() {}
    },
  );
  const scroller = document.createElement('div');
  let boxHeight = 500;
  Object.defineProperty(scroller, 'clientHeight', { get: () => boxHeight });
  const host = document.createElement('div');
  const root = createRoot(host);
  const render = (box: HTMLElement | null, value = 'a long value') =>
    act(() => root.render(<GrowingTextarea value={value} scroller={box} onChange={() => {}} />));

  render(null, '');
  const el = host.querySelector('textarea')!;
  Object.defineProperty(el, 'scrollHeight', { get: () => 2000 });
  render(null);
  expect(el.style.height).toBe(`${linesHeight(12, 0)}px`); // jsdom computes no padding or border

  render(scroller);
  expect(el.style.height).toBe('488px');

  // e.g. the find bar opening above the fields: no window resize
  boxHeight = 400;
  act(() => observed.get(scroller)!());
  expect(el.style.height).toBe('388px');
  act(() => root.unmount());
});
