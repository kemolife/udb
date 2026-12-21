import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../lib/ui';

/**
 * The click that closes the menu does nothing else, as with a native menu: the mousedown and click after the
 * pointerdown never reach the element under the pointer. Outlives the menu (it is gone by the time they fire).
 */
function swallowRestOfClick() {
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'click') done();
  };
  const done = () => {
    window.removeEventListener('mousedown', stop, true);
    window.removeEventListener('click', stop, true);
    clearTimeout(timer);
  };
  window.addEventListener('mousedown', stop, true);
  window.addEventListener('click', stop, true);
  // a drag or a press with no click: stop waiting
  const timer = setTimeout(done, 1000);
}

/** `a, b` or `a,b` → ['a', 'b'] */
export const splitValues = (v: string) =>
  v
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x !== '');

/** Values of a `multiple` choice in the type's order, so they read the same as the menu */
export function toggleValue(options: readonly string[], chosen: readonly string[], o: string): string[] {
  return chosen.includes(o) ? chosen.filter((c) => c !== o) : options.filter((x) => x === o || chosen.includes(x));
}

/** Screen box the menu opens next to: a field or a grid cell */
export interface Anchor {
  left: number;
  top: number;
  bottom: number;
  width: number;
}

const MAX_H = 260;
const ROW_H = 26;

/** Below the anchor, or above it when it does not fit below; fixed, so a scrolling panel does not cut it off */
export function menuPosition(a: Anchor, count: number, view = { width: window.innerWidth, height: window.innerHeight }): React.CSSProperties {
  const h = Math.min(MAX_H, Math.max(1, count) * ROW_H + 10);
  const width = Math.max(a.width, 160);
  const left = Math.max(8, Math.min(a.left, view.width - width - 8));
  const below = view.height - a.bottom - 8;
  const above = a.top - 8;
  if (below >= h || below >= above) return { left, width, top: a.bottom + 4, maxHeight: Math.min(MAX_H, below - 4) };
  return { left, width, bottom: view.height - a.top + 4, maxHeight: Math.min(MAX_H, above - 4) };
}

export type EnumCloseReason = 'pick' | 'escape' | 'outside' | 'tab' | 'blur';

interface ListProps {
  options: readonly string[];
  chosen: readonly string[];
  /** a click toggles a value and the list stays open */
  multiple?: boolean;
  onChoose: (value: string) => void;
  onClose: (reason: EnumCloseReason) => void;
  /** counts as inside: a press there does not close the list (the button that opened it) */
  inside?: RefObject<HTMLElement | null>;
  /** where it opens (window coordinates) */
  anchor: Anchor;
  ariaLabel: string;
}

/**
 * The open menu of ENUM values, like a native macOS popup menu: it takes the focus, nothing behind it scrolls,
 * and a click outside only closes it. Keys: arrows, Home and End move; typing jumps to a value; Enter or Space picks;
 * Esc and Tab close. No key reaches what is behind it.
 */
export function EnumList({ options, chosen, multiple = false, onChoose, onClose, inside, anchor, ariaLabel }: ListProps) {
  // start on the chosen value
  const [cursor, setCursor] = useState(() => Math.max(0, options.findIndex((o) => chosen.includes(o))));
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => list.current?.focus(), []);
  useEffect(() => {
    list.current?.querySelector(`[data-index="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  // nothing outside the list scrolls; a press outside closes it and goes nowhere else
  useEffect(() => {
    const inList = (e: Event) => !!list.current?.contains(e.target as Node);
    const noScroll = (e: Event) => {
      if (inList(e)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const outside = (e: Event) => {
      if (inList(e) || inside?.current?.contains(e.target as Node)) return;
      e.preventDefault();
      e.stopPropagation();
      swallowRestOfClick();
      close.current('outside');
    };
    const blur = () => close.current('blur');
    window.addEventListener('wheel', noScroll, { capture: true, passive: false });
    window.addEventListener('touchmove', noScroll, { capture: true, passive: false });
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('wheel', noScroll, { capture: true });
      window.removeEventListener('touchmove', noScroll, { capture: true });
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('blur', blur);
    };
  }, [inside]);

  const choose = (o: string) => {
    onChoose(o);
    if (!multiple) onClose('pick');
  };
  const onKey = (e: React.KeyboardEvent) => {
    // no key reaches the form (Enter = Apply), the popover (Esc) or the grid behind
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
    if (e.key === 'Tab') {
      onClose('tab');
      return; // let the focus move on
    }
    e.preventDefault();
    const last = options.length - 1;
    if (e.key === 'ArrowDown') setCursor((c) => Math.min(last, c + 1));
    else if (e.key === 'ArrowUp') setCursor((c) => Math.max(0, c - 1));
    else if (e.key === 'Home' || e.key === 'PageUp') setCursor(0);
    else if (e.key === 'End' || e.key === 'PageDown') setCursor(last);
    else if (e.key === 'Enter' || e.key === ' ') {
      const o = options[cursor];
      if (o !== undefined) choose(o);
      else onClose('pick');
    } else if (e.key === 'Escape') onClose('escape');
    else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // type-ahead: letters typed within a second add up to a prefix
      const now = Date.now();
      const text = (now - typed.current.at < 1000 ? typed.current.text : '') + e.key.toLowerCase();
      typed.current = { text, at: now };
      const hit = options.findIndex((o) => o.toLowerCase().startsWith(text));
      if (hit >= 0) setCursor(hit);
    }
  };

  return createPortal(
    <div
      ref={list}
      tabIndex={-1}
      className="fade-in fixed z-[60] overflow-y-auto overscroll-contain rounded-lg border border-line-strong bg-surface-2 p-1 text-[12.5px] shadow-[var(--shadow)] outline-none"
      style={menuPosition(anchor, options.length)}
      role="listbox"
      aria-multiselectable={multiple || undefined}
      aria-label={ariaLabel}
      onKeyDown={onKey}
      data-testid="enum-list"
    >
      {options.length === 0 && <div className="px-2 py-1.5 text-ink-3">The type has no values</div>}
      {options.map((o, i) => (
        <div
          key={o}
          data-index={i}
          role="option"
          aria-selected={chosen.includes(o)}
          className={cx('flex cursor-default items-center gap-1.5 rounded-md py-1 pl-1 pr-2', i === cursor ? 'bg-sel text-ink' : 'text-ink-2')}
          onMouseEnter={() => setCursor(i)}
          onClick={() => choose(o)}
        >
          <Check size={13} className={cx('shrink-0', !chosen.includes(o) && 'invisible')} />
          <span className={cx('mono min-w-0 flex-1 truncate', o === '' && 'text-ink-3')}>{o === '' ? '(empty)' : o}</span>
        </div>
      ))}
    </div>,
    document.getElementById('portal') ?? document.body,
  );
}

interface Props {
  /** the values of the ENUM / SET type */
  options: readonly string[];
  /** with `multiple`, a comma separated list */
  value: string;
  onChange: (value: string) => void;
  /** IN / NOT IN and SET columns: a click toggles a value and the menu stays open */
  multiple?: boolean;
  /** joins `multiple` values: ", " for a filter, "," for a SET value */
  separator?: string;
  onOpenChange?: (open: boolean) => void;
  autoFocus?: boolean;
  placeholder?: string;
  /** a row panel field: no border until hovered, like the text fields next to it */
  compact?: boolean;
  ariaLabel: string;
}

/**
 * Value field of an ENUM / SET column: a popup button with the type's values, like the macOS popup menu TablePlus uses.
 * Space, the arrows or a click open it; Enter on the closed button is left to the form around it.
 */
export default function EnumMenu({ options, value, onChange, multiple = false, separator = ', ', onOpenChange, autoFocus, placeholder, compact, ariaLabel }: Props) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const open = anchor !== null;
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const chosen = multiple ? splitValues(value) : value === '' ? [] : [value];

  const setOpen = (next: boolean) => {
    const r = button.current?.getBoundingClientRect();
    setAnchor(next && r ? { left: r.left, top: r.top, bottom: r.bottom, width: r.width } : null);
    onOpenChange?.(next);
  };
  const close = (reason: EnumCloseReason) => {
    setOpen(false);
    if (reason !== 'tab' && reason !== 'blur') button.current?.focus();
  };

  useEffect(() => {
    if (autoFocus) button.current?.focus();
  }, [autoFocus]);
  // the popover must not stay "open" in its parent after this field goes away
  useEffect(() => () => onOpenChange?.(false), [onOpenChange]);

  const onButtonKey = (e: React.KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
    }
  };

  const label = chosen.join(separator);

  return (
    <div ref={root} className="min-w-0 flex-1">
      <button
        ref={button}
        type="button"
        className={cx(
          compact
            ? 'mono flex h-7 w-full items-center gap-1.5 rounded-md border border-transparent px-2 text-left text-[12px] text-ink outline-none hover:border-line focus:border-sel-strong focus:bg-surface'
            : 'field flex h-8 w-full items-center gap-1.5 px-2 text-left',
          open && 'border-sel-strong shadow-[0_0_0_3px_var(--sel)]',
        )}
        onClick={() => (open ? close('pick') : setOpen(true))}
        onKeyDown={onButtonKey}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        data-testid="enum-menu"
      >
        <span className={cx('mono min-w-0 flex-1 truncate', !compact && 'text-[12.5px]', !label && (compact ? 'text-[var(--null-faint)]' : 'text-ink-3'))}>
          {label || placeholder || (multiple ? 'Choose values' : 'Choose a value')}
        </span>
        <ChevronDown size={14} className="shrink-0 text-ink-3" />
      </button>
      {anchor && (
        <EnumList
          options={options}
          chosen={chosen}
          multiple={multiple}
          onChoose={(o) => onChange(multiple ? toggleValue(options, chosen, o).join(separator) : o)}
          onClose={close}
          inside={root}
          anchor={anchor}
          ariaLabel={ariaLabel}
        />
      )}
    </div>
  );
}
