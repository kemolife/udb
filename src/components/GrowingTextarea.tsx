import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react';
import { cx } from '../lib/ui';

const LINE = 18;
/** py-1 + the 1px border, top and bottom */
const CHROME = 2 * 4 + 2 * 1;

/** Height in px for `lines` lines of text, padding and border included */
export const linesHeight = (lines: number) => lines * LINE + CHROME;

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
   * The container it scrolls in (e.g. a panel): it grows up to that container's visible height, so the whole
   * value shows, and measuring keeps the container's scroll position.
   */
  scroller?: HTMLElement | null;
};

/**
 * A textarea as tall as its wrapped text (from `minLines` to `maxLines`, or the height of its `scroller`, then it scrolls).
 * Grows and shrinks while typing and when its width or the window changes. Dragging its corner sets the
 * height by hand: from then on it keeps that height.
 */
export default function GrowingTextarea({ value, minLines = 2, maxLines = 12, scroller, className, ...rest }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  /** the height this component set last; any other height came from dragging the corner */
  const auto = useRef<number | null>(null);
  const handSized = useRef(false);

  const fit = () => {
    const el = ref.current;
    if (!el || handSized.current) return;
    // measuring sets the height to auto for a moment: keep the scroll position of what it sits in
    const box = scroller;
    const top = box?.scrollTop;
    el.style.height = 'auto';
    const h = fitHeight(el.scrollHeight + 2, linesHeight(minLines), box ? box.clientHeight - MARGIN : linesHeight(maxLines));
    el.style.height = `${h}px`;
    if (box && top !== undefined) box.scrollTop = top;
    auto.current = h;
  };

  /** the latest `fit`, for the listeners set up once below (it reads `scroller`, which can arrive a render late) */
  const fitRef = useRef(fit);
  // before the effects below, so they and the listeners call this render's `fit`
  useLayoutEffect(() => {
    fitRef.current = fit;
  });

  // the scroller arrives a render later than the field (a parent's ref is set after its children's effects)
  useLayoutEffect(() => fitRef.current(), [value, minLines, maxLines, scroller]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let width = el.offsetWidth;
    const fit = () => fitRef.current();
    const ro = new ResizeObserver(() => {
      if (auto.current !== null && Math.abs(el.offsetHeight - auto.current) > 1) handSized.current = true;
      else if (el.offsetWidth !== width) fit();
      width = el.offsetWidth;
    });
    ro.observe(el);
    // the window height can change the most it may grow to
    window.addEventListener('resize', fit);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, []);

  return <textarea ref={ref} rows={minLines} value={value} className={cx(className, 'resize-y py-1 leading-[18px]')} {...rest} />;
}
