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

it('keeps growing after its tab is hidden, and keeps a height dragged by hand', () => {
  let observed: ResizeObserverCallback = () => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: ResizeObserverCallback) {
        observed = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const render = (value: string) => act(() => root.render(<GrowingTextarea value={value} maxLines={50} onChange={() => {}} />));
  render('');
  const el = host.querySelector('textarea')!;
  let content = 100;
  Object.defineProperty(el, 'scrollHeight', { get: () => content });
  render('a');
  expect(el.style.height).toBe('100px');

  // the tab goes display: none, so the observer sees 0 × 0
  const entry = (w: number, h: number) => [{ borderBoxSize: [{ inlineSize: w, blockSize: h }] }] as unknown as ResizeObserverEntry[];
  act(() => observed(entry(0, 0), {} as ResizeObserver));
  content = 200;
  render('ab');
  expect(el.style.height).toBe('200px');

  // a click in the text, even with the height drifted from the one it set (a parent limiting it): it still grows
  let height = 190;
  Object.defineProperty(el, 'offsetHeight', { configurable: true, get: () => height });
  const press = (dragTo?: number) =>
    act(() => {
      el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      if (dragTo !== undefined) height = dragTo;
      window.dispatchEvent(new Event('pointerup'));
    });
  press();
  content = 300;
  render('abc');
  expect(el.style.height).toBe('300px');

  // typing while a selection is held: `fit` sets 350px during the press, which isn't a drag
  height = 300;
  act(() => el.dispatchEvent(new Event('pointerdown', { bubbles: true })));
  content = 350;
  render('abc ');
  expect(el.style.height).toBe('350px');
  height = 350;
  act(() => window.dispatchEvent(new Event('pointerup')));
  content = 300;
  render('abc');
  expect(el.style.height).toBe('300px');

  // dragging the corner to 150px: from then on it keeps that height
  height = 300;
  press(150);
  el.style.height = '150px';
  content = 400;
  render('abcd');
  expect(el.style.height).toBe('150px');
  act(() => root.unmount());
  host.remove();
});
