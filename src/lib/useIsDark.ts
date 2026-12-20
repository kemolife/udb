import { useSyncExternalStore } from 'react';
import { useApp } from '../store/app';

const QUERY = '(prefers-color-scheme: dark)';

function subscribe(onChange: () => void) {
  const mq = window.matchMedia?.(QUERY);
  mq?.addEventListener('change', onChange);
  return () => mq?.removeEventListener('change', onChange);
}
const systemDarkNow = () => window.matchMedia?.(QUERY).matches ?? false;

/** Whether the OS is in dark mode now; follows the switch while the app runs. */
export function useSystemDark(): boolean {
  return useSyncExternalStore(subscribe, systemDarkNow);
}

/** Whether the app shows its dark theme now (for widgets like CodeMirror that take light/dark): the chosen theme, or the OS's for System. */
export function useIsDark(): boolean {
  const themeMode = useApp((s) => s.theme);
  const systemDark = useSystemDark();
  return themeMode === 'system' ? systemDark : themeMode === 'dark';
}
