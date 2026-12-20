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

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'rows' | 'style'> & {
  value: string;
  minLines?: number;
  /** the most it grows to, in lines; ignored when `maxHeight` is given */
  maxLines?: number;
  /** the most it grows to, in px, measured each time it fits (e.g. the visible height of the panel it is in) */
  maxHeight?: (el: HTMLTextAreaElement) => number;
};

/**
 * A textarea as tall as its wrapped text (from `minLines` to `maxLines` or `maxHeight`, then it scrolls).
 * Grows and shrinks while typing and when its width or the window changes. Dragging its corner sets the
 * height by hand: from then on it keeps that height.
 */
export default function GrowingTextarea({ value, minLines = 2, maxLines = 12, maxHeight, className, ...rest }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  /** the height this component set last; any other height came from dragging the corner */
  const auto = useRef<number | null>(null);
  const handSized = useRef(false);

  const fit = () => {
    const el = ref.current;
    if (!el || handSized.current) return;
    // measuring sets the height to auto for a moment: keep the scroll position of what it sits in
    const scroller = scrollParent(el);
    const top = scroller?.scrollTop;
    el.style.height = 'auto';
    const h = fitHeight(el.scrollHeight + 2, linesHeight(minLines), maxHeight ? maxHeight(el) : linesHeight(maxLines));
    el.style.height = `${h}px`;
    if (scroller && top !== undefined) scroller.scrollTop = top;
    auto.current = h;
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(fit, [value, minLines, maxLines]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let width = el.offsetWidth;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <textarea ref={ref} rows={minLines} value={value} className={cx(className, 'resize-y py-1 leading-[18px]')} {...rest} />;
}
