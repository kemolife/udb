import { useEffect, useRef, type RefObject } from 'react';

export type DismissReason = 'outside' | 'escape' | 'blur' | 'resize';

/**
 * Open popups, oldest first. Only the last one (on top) reacts to clicks outside, scrolling and Escape, so a menu
 * opened inside a popover closes alone and the popover around it needs no wiring.
 * The order is the order they open in; two popups opening in the same render would stack child first.
 */
const stack: object[] = [];
const isTop = (token: object) => stack[stack.length - 1] === token;

/** Lets the grid's own editor ignore clicks on it (see ClickOutsideContainer in glide-data-grid) */
export const CLICK_OUTSIDE_IGNORE = 'click-outside-ignore';

/** z-index of a modal popup's backdrop; the popup itself goes above it */
export const BACKDROP_Z = 59;

/**
 * A transparent layer under a modal popup: nothing behind it scrolls or gets a click while the popup is open, and a
 * click on it closes the popup. It goes away with the popup, so no listener outlives it.
 */
function createBackdrop(onOutside: () => void): () => void {
  const el = document.createElement('div');
  el.className = CLICK_OUTSIDE_IGNORE;
  el.dataset.testid = 'popup-backdrop';
  Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: String(BACKDROP_Z) });
  const block = (e: Event) => e.preventDefault();
  const close = (e: Event) => {
    e.preventDefault();
    onOutside();
  };
  el.addEventListener('wheel', block, { passive: false });
  el.addEventListener('touchmove', block, { passive: false });
  // keep the focus in the popup until the click closes it
  el.addEventListener('mousedown', block);
  el.addEventListener('click', close);
  el.addEventListener('contextmenu', close);
  (document.getElementById('portal') ?? document.body).append(el);
  return () => el.remove();
}

/**
 * Closes a floating element (menu, popover) on a click outside it, scroll, Escape or window blur.
 * Uses pointerdown in the capture phase: the data grid cancels pointer events, so no mousedown would follow.
 * Forms pass `closeOnBlur = false`: switching to another app to copy something must not close them.
 * `modal` popups (value menus) put a backdrop behind them instead: while open nothing else scrolls or takes a click,
 * the click that closes them goes nowhere else, and a window resize closes them (their position would be stale).
 */
export function useDismiss(ref: RefObject<HTMLElement | null>, onClose: (reason: DismissReason) => void, active = true, closeOnBlur = true, modal = false) {
  // a new onClose each render must not move this popup to the top of the stack
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!active) return;
    const token = {};
    stack.push(token);
    const outside = (e: Event) => isTop(token) && !ref.current?.contains(e.target as Node) && close.current('outside');
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && isTop(token) && close.current('escape');
    const blur = () => close.current('blur');
    const resize = () => close.current('resize');
    const removeBackdrop = modal ? createBackdrop(() => isTop(token) && close.current('outside')) : null;
    if (!modal) {
      window.addEventListener('pointerdown', outside, true);
      window.addEventListener('wheel', outside, true);
    } else window.addEventListener('resize', resize);
    if (closeOnBlur) window.addEventListener('blur', blur);
    window.addEventListener('keydown', esc);
    return () => {
      stack.splice(stack.indexOf(token), 1);
      removeBackdrop?.();
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('wheel', outside, true);
      window.removeEventListener('resize', resize);
      window.removeEventListener('blur', blur);
      window.removeEventListener('keydown', esc);
    };
  }, [ref, active, closeOnBlur, modal]);
}
