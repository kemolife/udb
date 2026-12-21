import { useEffect, useId, useRef, useState } from 'react';
import { cx } from './ui';

/** Surface of a dropdown list (column picker, value menus) */
export const LIST_SURFACE = 'overflow-y-auto overscroll-contain rounded-lg border border-line-strong bg-surface-2 p-1 shadow-[var(--shadow)]';

/**
 * Keyboard cursor of a listbox: which row is highlighted, kept in view, and announced with aria-activedescendant
 * (the focus stays on the field or the list; aria-selected marks the chosen values, as everywhere in the app).
 */
export function useListNav(count: number, open = true, initial = 0) {
  const [cursor, setCursor] = useState(initial);
  const listRef = useRef<HTMLDivElement>(null);
  const base = useId();
  const optionId = (i: number) => `${base}option-${i}`;

  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-index="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor, open]);

  const clamp = (i: number) => Math.min(count - 1, Math.max(0, i));
  return {
    cursor,
    setCursor,
    listRef,
    /** move the cursor by `delta` rows, or to the first / last row */
    step: (delta: number) => setCursor((c) => clamp(c + delta)),
    first: () => setCursor(0),
    last: () => setCursor(clamp(count - 1)),
    listId: `${base}list`,
    /** for aria-activedescendant on the element that has the focus */
    activeId: open && count > 0 ? optionId(clamp(cursor)) : undefined,
    /** props of row `i`: id, index, role and hover */
    optionProps: (i: number, selected: boolean) => ({
      id: optionId(i),
      'data-index': i,
      role: 'option' as const,
      'aria-selected': selected,
      onMouseEnter: () => setCursor(i),
    }),
    /** look of row `i`: highlighted when it has the cursor */
    rowClass: (i: number, extra?: string) => cx('flex cursor-default items-center rounded-md py-1', i === cursor ? 'bg-sel text-ink' : 'text-ink-2', extra),
  };
}
