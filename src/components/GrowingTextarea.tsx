import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react';
import { cx } from '../lib/ui';

const LINE = 18;

/** Height in px for `lines` lines of text, plus `chrome`: the padding and border, top and bottom */
export const linesHeight = (lines: number, chrome: number) => lines * LINE + chrome;

/** Padding and border of `el`, top and bottom, in px, and the border alone (which scrollHeight leaves out) */
function chromeOf(el: HTMLElement): { chrome: number; border: number } {
  const cs = getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  const border = px(cs.borderTopWidth) + px(cs.borderBottomWidth);
  return { chrome: px(cs.paddingTop) + px(cs.paddingBottom) + border, border };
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
  /** the height this component set last; any other height came from dragging the corner */
  const auto = useRef<number | null>(null);
  const handSized = useRef(false);
  /** padding and border, measured once per className (they come from it), so typing skips a style read */
  const chrome = useRef<{ className: string | undefined; value: ReturnType<typeof chromeOf> } | null>(null);
  /** what the last measure was for */
  const measured = useRef<{ value: string; min: number; width: number; cap: number } | null>(null);

  const fit = () => {
    const el = ref.current;
    if (!el || handSized.current) return;
    if (!chrome.current || chrome.current.className !== className) chrome.current = { className, value: chromeOf(el) };
    const { chrome: pad, border } = chrome.current.value;
    const min = linesHeight(minLines, pad);
    const cap = scroller ? scroller.height - MARGIN : linesHeight(maxLines, pad);
    const width = el.offsetWidth;
    // only the most it may grow to changed (e.g. the panel's height), and the text is under both the old and the
    // new cap: its height stays, so it skips the measure (with a panel of fields, a resize measures only the long ones)
    const last = measured.current;
    if (last && auto.current !== null && last.value === value && last.min === min && last.width === width && auto.current < Math.min(last.cap, cap)) {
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
    measured.current = { value, min, width, cap };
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
    let width = el.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (auto.current !== null && Math.abs(el.offsetHeight - auto.current) > 1) handSized.current = true;
      else if (el.offsetWidth !== width) fitRef.current();
      width = el.offsetWidth;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return <textarea ref={ref} rows={minLines} value={value} className={cx(className, 'resize-y py-1 leading-[18px]')} {...rest} />;
}
