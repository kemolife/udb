import { useEffect, useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

/** What a menu opens from, in window coordinates: a button's rect, or a point (a right-click) */
export interface Anchor {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export const pointAnchor = (x: number, y: number): Anchor => ({ top: y, bottom: y, left: x, right: x });

/**
 * Where a menu of this size goes, in window coordinates: below its anchor, or above it when it does not fit
 * below but does above. `right`: its right edge lines up with the anchor's (a ⋯ button at the end of a row);
 * `left`: its left edge does (a right-click). Kept inside the window.
 */
export function placeMenu(
  anchor: Anchor,
  size: { width: number; height: number },
  view: { width: number; height: number },
  align: 'left' | 'right',
  gap = 4,
  margin = 8,
): { left: number; top: number } {
  const below = anchor.bottom + gap;
  const above = anchor.top - gap - size.height;
  const top = below + size.height <= view.height - margin || above < margin ? below : above;
  const left = align === 'right' ? anchor.right - size.width : anchor.left;
  return { left: Math.max(margin, Math.min(left, view.width - margin - size.width)), top: Math.max(margin, top) };
}

/**
 * Position for a menu drawn in the portal (fixed, so no card clips it), measured before it is painted.
 * It closes when anything under it scrolls or the window resizes: a fixed menu would stay put while its
 * button moves away.
 */
export function useMenuPlacement(ref: RefObject<HTMLElement | null>, anchor: Anchor | null, align: 'left' | 'right', onClose: () => void): CSSProperties {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!anchor || !el) return setPos(null);
    const r = el.getBoundingClientRect();
    setPos(placeMenu(anchor, { width: r.width, height: r.height }, { width: window.innerWidth, height: window.innerHeight }, align));
  }, [ref, anchor, align]);
  useEffect(() => {
    if (!anchor) return;
    const scroll = (e: Event) => !ref.current?.contains(e.target as Node) && onClose();
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', onClose);
    };
  }, [ref, anchor, onClose]);
  // until it is measured: where it will most likely go, unseen
  return pos ?? { left: anchor?.left ?? 0, top: anchor?.bottom ?? 0, visibility: 'hidden' };
}
