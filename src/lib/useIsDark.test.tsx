import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { useApp } from '../store/app';
import { useIsDark } from './useIsDark';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('System follows the OS switch while the app runs; Light and Dark ignore it', () => {
  let listener: ((e: MediaQueryListEvent) => void) | null = null;
  let osDark = false;
  window.matchMedia = (() => ({
    get matches() {
      return osDark;
    },
    addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => (listener = fn),
    removeEventListener: () => (listener = null),
  })) as unknown as typeof window.matchMedia;
  const seen: boolean[] = [];
  function Probe() {
    seen.push(useIsDark());
    return null;
  }
  useApp.setState({ theme: 'system' });
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(<Probe />));
  expect(seen.at(-1)).toBe(false);
  osDark = true;
  act(() => listener!({ matches: true } as MediaQueryListEvent));
  expect(seen.at(-1)).toBe(true);
  act(() => useApp.setState({ theme: 'light' }));
  expect(seen.at(-1)).toBe(false);
  act(() => root.unmount());
});
