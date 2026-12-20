import { useLayoutEffect, useRef, type PointerEvent, type TextareaHTMLAttributes } from 'react';
import { cx } from '../lib/ui';

/** The line height the field's class sets (`leading-[18px]`); used only when the style can't be read (as in jsdom) */
const LINE = 18;

/** Height in px for `lines` lines of `line` px, plus `chrome`: the padding and border, top and bottom */
export const linesHeight = (lines: number, chrome: number, line = LINE) => lines * line + chrome;

/**
 * Padding and border of `el`, top and bottom, in px, the border alone (which scrollHeight leaves out), and the line
 * height: all read from its style, so the CSS is the one place they are set.
 */
function chromeOf(el: HTMLElement): { chrome: number; border: number; line: number } {
  const cs = getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  const border = px(cs.borderTopWidth) + px(cs.borderBottomWidth);
  return { chrome: px(cs.paddingTop) + px(cs.paddingBottom) + border, border, line: parseFloat(cs.lineHeight) || LINE };
}

/** Height that fits `content` (the text's scrollHeight) between `min` and `max` px */
export function fitHeight(content: number, min: number, max: number): number {
  return Math.min(Math.max(content, min), Math.max(min, max));
}

/** Room left above and below it when it grows to the height of the container it scrolls in */
const MARGIN = 12;

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'rows' | 'style'> & {
  value: string;
  minLines?: number;
  /** the most it grows to, in lines; ignored when `scroller` is given */
  maxLines?: number;
  /**
   * The container it scrolls in (e.g. a panel) and that container's visible height: it grows up to that height, so
   * the whole value shows, and refits when it changes; measuring keeps the container's scroll position. The owner
   * watches the container once for all its fields, so a resize doesn't run one observer per field.
   */
  scroller?: Scroller | null;
};

export interface Scroller {
  el: HTMLElement;
  height: number;
}

/**
 * A textarea as tall as its wrapped text (from `minLines` to `maxLines`, or the height of its `scroller`, then it scrolls).
 * Grows and shrinks while typing and when its width or the scroller's height changes. Dragging its corner sets the
 * height by hand: from then on it keeps that height.
 */
export default function GrowingTextarea({ value, minLines = 2, maxLines = 12, scroller, className, ...rest }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  /** the height this component set last */
  const auto = useRef<number | null>(null);
  const handSized = useRef(false);
  /** padding and border, measured once per className (they come from it), so typing skips a style read */
  const chrome = useRef<{ className: string | undefined; value: ReturnType<typeof chromeOf> } | null>(null);
  /** what the last measure was for */
  const measured = useRef<{ value: string; min: number; width: number; cap: number } | null>(null);
  /** the field's width as its ResizeObserver last saw it, so `fit` reads no layout when it can skip the measure */
  const width = useRef<number | null>(null);

  const fit = () => {
    const el = ref.current;
    if (!el || handSized.current) return;
    if (!chrome.current || chrome.current.className !== className) chrome.current = { className, value: chromeOf(el) };
    const { chrome: pad, border, line } = chrome.current.value;
    const min = linesHeight(minLines, pad, line);
    const cap = scroller ? scroller.height - MARGIN : linesHeight(maxLines, pad, line);
    width.current ??= el.offsetWidth;
    const w = width.current;
    // only the most it may grow to changed (e.g. the panel's height), and the text is under both the old and the
    // new cap: its height stays, so it skips the measure (with a panel of fields, a resize measures only the long ones)
    const last = measured.current;
    if (last && auto.current !== null && last.value === value && last.min === min && last.width === w && auto.current < Math.min(last.cap, cap)) {
      measured.current = { ...last, cap };
      return;
    }
    // measuring sets the height to auto for a moment: keep the scroll position of what it sits in
    const box = scroller?.el;
    const top = box?.scrollTop;
    el.style.height = 'auto';
    const h = fitHeight(el.scrollHeight + border, min, cap);
    el.style.height = `${h}px`;
    if (box && top !== undefined) box.scrollTop = top;
    auto.current = h;
    measured.current = { value, min, width: w, cap };
  };

  /** the latest `fit`, for the listeners set up once below (it reads `scroller`, which can arrive a render late) */
  const fitRef = useRef(fit);
  // before the effects below, so they and the listeners call this render's `fit`
  useLayoutEffect(() => {
    fitRef.current = fit;
  });

  // the scroller arrives a render later than the field (a parent's ref is set after its children's effects)
  useLayoutEffect(() => fitRef.current(), [value, minLines, maxLines, scroller?.el, scroller?.height]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    width.current = el.offsetWidth;
    const ro = new ResizeObserver(([entry]) => {
      // the border box from the entry: the observer already measured it
      const w = entry?.borderBoxSize?.[0]?.inlineSize ?? el.offsetWidth;
      // 0 while hidden (an inactive tab is display: none): nothing to fit, and showing it again restores the width
      if (w === 0 || w === width.current) return;
      width.current = w;
      fitRef.current();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /**
   * A drag on the corner: after a pointer went down on the field and came up, its height is neither the one it had
   * then nor the one `fit` set last. Comparing with the press means a height that drifted some other way (a parent
   * limiting it, a rounded cap) never turns a click into a drag; comparing with `fit` means a refit during the press
   * (typing while holding a selection) doesn't either.
   */
  const onPointerDown = (e: PointerEvent<HTMLTextAreaElement>) => {
    rest.onPointerDown?.(e);
    const before = e.currentTarget.offsetHeight;
    const up = () => {
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      const h = ref.current?.offsetHeight;
      if (h === undefined) return;
      if (Math.abs(h - before) > 1 && (auto.current === null || Math.abs(h - auto.current) > 1)) handSized.current = true;
    };
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
  };

  return <textarea ref={ref} rows={minLines} value={value} className={cx(className, 'resize-y py-1 leading-[18px]')} {...rest} onPointerDown={onPointerDown} />;
}
