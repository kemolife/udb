import { useEffect, useState } from 'react';
import { useApp } from '../store/app';

const QUERY = '(prefers-color-scheme: dark)';

/** Whether the OS is in dark mode now; follows the switch while the app runs. */
export function useSystemDark(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia?.(QUERY).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(QUERY);
    const fn = (e: MediaQueryListEvent) => setDark(e.matches);
    mq?.addEventListener('change', fn);
    return () => mq?.removeEventListener('change', fn);
  }, []);
  return dark;
}

/** Whether the app shows its dark theme now (for widgets like CodeMirror that take light/dark): the chosen theme, or the OS's for System. */
export function useIsDark(): boolean {
  const themeMode = useApp((s) => s.theme);
  const systemDark = useSystemDark();
  return themeMode === 'system' ? systemDark : themeMode === 'dark';
}
