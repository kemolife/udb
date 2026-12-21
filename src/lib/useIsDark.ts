import { useMemo } from 'react';
import { useApp } from '../store/app';

/** Whether the app shows its dark theme now (for widgets like CodeMirror that take light/dark). */
export function useIsDark(): boolean {
  const themeMode = useApp((s) => s.theme);
  return useMemo(() => {
    if (themeMode !== 'system') return themeMode === 'dark';
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  }, [themeMode]);
}
