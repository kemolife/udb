import { useEffect, type RefObject } from 'react';

export type DismissReason = 'outside' | 'escape' | 'blur';

export interface DismissOptions {
  /** close when the window loses focus (default). Forms pass false: switching to another app to copy something must not close them. */
  closeOnBlur?: boolean;
  /** the element that opened it (a field, a button): a click on it is not "outside", so the opener can toggle it */
  owner?: HTMLElement | null;
  /** the mouse wheel outside it: close it (default, menus), or block it so nothing behind it scrolls (lists that stay put, like a macOS menu) */
  wheel?: 'close' | 'block';
}

/**
 * Closes a floating element (menu, popover, list) on a click outside it, the wheel, Escape or window blur.
 * Uses pointerdown in the capture phase: the data grid cancels pointer events, so no mousedown would follow.
 * The fourth argument may still be a plain `closeOnBlur` boolean.
 */
export function useDismiss(ref: RefObject<HTMLElement | null>, onClose: (reason: DismissReason) => void, active = true, options: boolean | DismissOptions = {}) {
  const { closeOnBlur = true, owner = null, wheel = 'close' } = typeof options === 'boolean' ? { closeOnBlur: options } : options;
  useEffect(() => {
    if (!active) return;
    const inside = (e: Event) => e.target instanceof Node && (!!ref.current?.contains(e.target) || !!owner?.contains(e.target));
    const outside = (e: Event) => !inside(e) && onClose('outside');
    const onWheel = (e: WheelEvent) => {
      if (inside(e)) return;
      if (wheel === 'block') e.preventDefault();
      else onClose('outside');
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose('escape');
    const blur = () => onClose('blur');
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('wheel', onWheel, { capture: true, passive: wheel !== 'block' });
    if (closeOnBlur) window.addEventListener('blur', blur);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('blur', blur);
      window.removeEventListener('keydown', esc);
    };
  }, [ref, onClose, active, closeOnBlur, owner, wheel]);
}
