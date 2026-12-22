import { useSyncExternalStore } from 'react';
import { useApp } from '../store/app';

const darkQuery = () => window.matchMedia?.('(prefers-color-scheme: dark)');

function subscribe(onChange: () => void): () => void {
  const mq = darkQuery();
  mq?.addEventListener('change', onChange);
  return () => mq?.removeEventListener('change', onChange);
}

/** Whether the app shows its dark theme now (for widgets like CodeMirror that take light/dark). Follows the OS in 'system' mode. */
export function useIsDark(): boolean {
  const themeMode = useApp((s) => s.theme);
  const systemDark = useSyncExternalStore(subscribe, () => darkQuery()?.matches ?? false);
  return themeMode === 'system' ? systemDark : themeMode === 'dark';
}
