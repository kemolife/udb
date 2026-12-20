import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../lib/ui';

/** NULL / DEFAULT, offered below the values when the column allows them */
export type EnumSpecial = 'null' | 'default';

export interface EnumItem {
  label: string;
  value?: string;
  special?: EnumSpecial;
}

const SPECIAL_LABEL: Record<EnumSpecial, string> = { null: 'NULL', default: 'DEFAULT' };

/** The column's values, then the NULL / DEFAULT it allows */
export function enumItems(choices: string[], specials: EnumSpecial[] = []): EnumItem[] {
  return [...choices.map((v) => ({ label: v === '' ? '(empty)' : v, value: v })), ...specials.map((k) => ({ label: SPECIAL_LABEL[k], special: k }))];
}

/** Index of the item holding the value now: `current` is a value, or NULL / DEFAULT; -1 when none matches */
export function currentIndex(items: EnumItem[], current: { value: string } | { special: EnumSpecial } | null): number {
  if (!current) return -1;
  return items.findIndex((it) => ('special' in current ? it.special === current.special : it.special === undefined && it.value === current.value));
}

/** Index of the item to start on: the one typed to open the list, else the current one */
export function startIndex(items: EnumItem[], current: number, typed?: string): number {
  if (typed) {
    const t = typed.toLowerCase();
    const hit = items.findIndex((it) => it.label.toLowerCase().startsWith(t));
    if (hit >= 0) return hit;
  }
  return Math.max(0, current);
}

export type Movement = readonly [-1 | 0 | 1, -1 | 0 | 1];

interface Props {
  items: EnumItem[];
  /** index of the item holding the value now, -1 for none */
  current: number;
  /** the field or cell it opens on, in window coordinates */
  anchor: { x: number; y: number; width: number; height: number };
  /** a letter typed to open the list */
  typed?: string;
  /** movement: where Enter (down) or Tab (sideways) asks to go next */
  onPick: (item: EnumItem, movement: Movement) => void;
  /** closes it without a pick on Escape, a click outside or leaving the app; the grid handles these itself */
  onCancel?: () => void;
  /** clicks here are not "outside": the field that opened the list toggles it itself */
  owner?: HTMLElement | null;
  testId?: string;
}

/**
 * The list of an ENUM column's values (then NULL / DEFAULT), used by the grid and the row panel.
 * Opens over its field, flips up near the bottom of the window. Arrows move, letters jump, Enter / Tab / click pick.
 * Like a macOS menu, nothing behind it scrolls while it is open.
 */
export default function EnumList({ items, current, anchor, typed: typedFirst, onPick, onCancel, owner, testId = 'enum-list' }: Props) {
  const [active, setActive] = useState(() => startIndex(items, current, typedFirst));
  const listRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: anchor.x, top: anchor.y });
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const margin = 8;
    let top = anchor.y;
    if (top + height > window.innerHeight - margin) top = Math.max(margin, anchor.y + anchor.height - height);
    const left = Math.max(margin, Math.min(anchor.x, window.innerWidth - width - margin));
    setPos({ left, top });
    // placed once, when it opens: nothing behind it scrolls while it is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const inside = (e: Event) => e.target instanceof Node && !!listRef.current?.contains(e.target);
    const block = (e: WheelEvent) => !inside(e) && e.preventDefault();
    window.addEventListener('wheel', block, { capture: true, passive: false });
    if (!onCancel) return () => window.removeEventListener('wheel', block, { capture: true });
    const outside = (e: Event) => !inside(e) && !(e.target instanceof Node && owner?.contains(e.target)) && onCancel();
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('blur', onCancel);
    return () => {
      window.removeEventListener('wheel', block, { capture: true });
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('blur', onCancel);
    };
  }, [onCancel, owner]);
  // letters typed while the list is open jump to the next item starting with them
  const typed = useRef({ text: '', at: 0 });

  useEffect(() => listRef.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const pick = (i: number, movement: Movement = [0, 0]) => items[i] && onPick(items[i], movement);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const stop = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (e.key === 'ArrowDown') {
      stop();
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      stop();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Home' || e.key === 'End') {
      stop();
      setActive(e.key === 'Home' ? 0 : items.length - 1);
    } else if (e.key === 'Enter' && !e.shiftKey) {
      stop();
      pick(active, [0, 1]);
    } else if (e.key === 'Tab') {
      stop();
      pick(active, [e.shiftKey ? -1 : 1, 0]);
    } else if (e.key === 'Escape' && onCancel) {
      stop();
      onCancel();
    } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      stop();
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
      const t = typed.current.text;
      const from = t.length === 1 ? active + 1 : active;
      const order = [...items.keys()].map((k) => (from + k) % items.length);
      const hit = order.find((k) => items[k].label.toLowerCase().startsWith(t));
      if (hit !== undefined) setActive(hit);
    }
    // in the grid, Escape falls through: the grid closes its editor without saving
  };

  return createPortal(
    <div
      ref={listRef}
      role="listbox"
      tabIndex={-1}
      aria-activedescendant={`${testId}-opt-${active}`}
      // click-outside-ignore: the grid treats clicks here as inside its editor
      className="click-outside-ignore fade-in fixed z-[1001] max-h-[260px] overflow-y-auto rounded-lg border border-line-strong bg-surface-2 py-1 text-[12px] shadow-[var(--shadow)] outline-none"
      style={{ left: pos.left, top: pos.top, minWidth: Math.max(140, anchor.width) }}
      onKeyDown={onKeyDown}
      data-testid={testId}
    >
      {items.map((it, i) => (
        <Fragment key={it.special ?? `v:${it.value}`}>
          {/* a line between the values and NULL / DEFAULT */}
          {it.special && i > 0 && !items[i - 1].special && <div className="mx-2 my-1 h-px bg-line" role="separator" />}
          <div
            id={`${testId}-opt-${i}`}
            data-index={i}
            role="option"
            aria-selected={i === active}
            className={cx(
              'mono flex cursor-pointer items-center gap-2 px-2.5 py-1',
              i === active ? 'bg-sel text-ink' : it.special ? 'text-ink-3' : 'text-ink-2',
              i === current && 'font-semibold',
            )}
            onMouseEnter={() => setActive(i)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(i)}
          >
            <span className="w-2 shrink-0 text-accent">{i === current ? '✓' : ''}</span>
            <span className="truncate">{it.label}</span>
          </div>
        </Fragment>
      ))}
    </div>,
    document.getElementById('portal') ?? document.body,
  );
}
