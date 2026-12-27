import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SPECIAL_LABEL, type SpecialValue } from '../lib/fieldValues';
import { BACKDROP_Z, CLICK_OUTSIDE_IGNORE, useDismiss, type DismissReason } from '../lib/useDismiss';
import { LIST_SURFACE, useListNav } from '../lib/useListNav';
import { cx } from '../lib/ui';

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

export type EnumCloseReason = 'pick' | 'tab' | DismissReason;

interface ListProps {
  options: readonly string[];
  chosen: readonly string[];
  /** a click toggles a value and the list stays open */
  multiple?: boolean;
  onChoose: (value: string) => void;
  onClose: (reason: EnumCloseReason) => void;
  /** where it opens (window coordinates) */
  anchor: Anchor;
  /** start on the first value with this prefix (a key typed on a grid cell) */
  initialText?: string;
  /** NULL / DEFAULT entries below the values, when the column allows them */
  specials?: readonly SpecialValue[];
  /** the one the value holds now (checked instead of a value) */
  special?: SpecialValue | null;
  /** an entry was picked: sets the whole value, also for SET, and closes the menu */
  onSpecial?: (s: SpecialValue) => void;
  ariaLabel: string;
}

/**
 * The open menu of ENUM values, like a native macOS popup menu. A modal popup (useDismiss): nothing behind it
 * scrolls, a click outside only closes it, a window resize closes it. Keys: arrows, Home and End move; typing jumps
 * to a value; Enter or Space picks; Esc and Tab close. No key reaches what is behind it.
 */
export function EnumList({ options, chosen, multiple = false, onChoose, onClose, anchor, initialText, specials = [], special = null, onSpecial, ariaLabel }: ListProps) {
  // rows: the values, then NULL / DEFAULT
  const count = options.length + specials.length;
  const startAt = () => {
    const typed = initialText?.toLowerCase();
    if (typed) return Math.max(0, options.findIndex((o) => o.toLowerCase().startsWith(typed)));
    if (special && specials.includes(special)) return options.length + specials.indexOf(special);
    return Math.max(0, options.findIndex((o) => chosen.includes(o)));
  };
  const nav = useListNav(count, true, startAt());
  const typed = useRef({ text: initialText?.toLowerCase() ?? '', at: Date.now() });
  useDismiss(nav.listRef, onClose, true, true, true);

  useEffect(() => nav.listRef.current?.focus(), [nav.listRef]);

  const choose = (o: string) => {
    onChoose(o);
    if (!multiple) onClose('pick');
  };
  const chooseSpecial = (sp: SpecialValue) => {
    onSpecial?.(sp);
    onClose('pick');
  };
  const pickRow = (i: number) => {
    if (i < options.length) choose(options[i]);
    else if (specials[i - options.length]) chooseSpecial(specials[i - options.length]);
    else onClose('pick');
  };
  const onKey = (e: React.KeyboardEvent) => {
    // no key reaches the form (Enter = Apply) or the grid behind
    e.stopPropagation();
    if (e.key === 'Tab') {
      onClose('tab');
      return; // let the focus move on
    }
    e.preventDefault();
    if (e.key === 'ArrowDown') nav.step(1);
    else if (e.key === 'ArrowUp') nav.step(-1);
    else if (e.key === 'Home' || e.key === 'PageUp') nav.first();
    else if (e.key === 'End' || e.key === 'PageDown') nav.last();
    else if (e.key === 'Enter' || e.key === ' ') pickRow(nav.cursor);
    else if (e.key === 'Escape') onClose('escape');
    else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // type-ahead: letters typed within a second add up to a prefix
      const now = Date.now();
      const text = (now - typed.current.at < 1000 ? typed.current.text : '') + e.key.toLowerCase();
      typed.current = { text, at: now };
      const hit = options.findIndex((o) => o.toLowerCase().startsWith(text));
      if (hit >= 0) nav.setCursor(hit);
    }
  };

  return createPortal(
    <div
      ref={nav.listRef}
      id={nav.listId}
      tabIndex={-1}
      className={cx('fade-in fixed text-[12.5px] outline-none', LIST_SURFACE, CLICK_OUTSIDE_IGNORE)}
      style={{ ...menuPosition(anchor, options.length), zIndex: BACKDROP_Z + 1 }}
      role="listbox"
      aria-multiselectable={multiple || undefined}
      aria-activedescendant={nav.activeId}
      aria-label={ariaLabel}
      onKeyDown={onKey}
      data-testid="enum-list"
    >
      {options.length === 0 && <div className="px-2 py-1.5 text-ink-3">The type has no values</div>}
      {options.map((o, i) => {
        // NULL / DEFAULT stand for the whole value: no value is checked then
        const on = !special && chosen.includes(o);
        return (
          <div key={o} {...nav.optionProps(i, on)} className={nav.rowClass(i, 'gap-1.5 pl-1 pr-2')} onClick={() => choose(o)}>
            <Check size={13} className={cx('shrink-0', !on && 'invisible')} />
            <span className={cx('mono min-w-0 flex-1 truncate', o === '' && 'text-ink-3')}>{o === '' ? '(empty)' : o}</span>
          </div>
        );
      })}
      {specials.length > 0 && <div className="mx-1 my-1 h-px bg-line" role="separator" />}
      {specials.map((sp, j) => {
        const i = options.length + j;
        return (
          <div key={sp} {...nav.optionProps(i, special === sp)} className={nav.rowClass(i, 'gap-1.5 pl-1 pr-2')} onClick={() => chooseSpecial(sp)} data-special={sp}>
            <Check size={13} className={cx('shrink-0', special !== sp && 'invisible')} />
            <span className={cx('mono min-w-0 flex-1 truncate text-[12px]', i !== nav.cursor && 'text-ink-3')}>{SPECIAL_LABEL[sp]}</span>
          </div>
        );
      })}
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
  autoFocus?: boolean;
  placeholder?: string;
  /** a row panel field: the panel draws the box around it */
  compact?: boolean;
  /** NULL / DEFAULT entries, their current one and what picking one does (see EnumList) */
  specials?: readonly SpecialValue[];
  special?: SpecialValue | null;
  onSpecial?: (s: SpecialValue) => void;
  ariaLabel: string;
}

/**
 * Value field of an ENUM / SET column: a popup button with the type's values, like the macOS popup menu TablePlus uses.
 * Space, the arrows or a click open it; Enter on the closed button is left to the form around it.
 * A popover around it needs no wiring: the open list is the topmost popup, so only it reacts to clicks and keys.
 */
export default function EnumMenu({ options, value, onChange, multiple = false, separator = ', ', autoFocus, placeholder, compact, specials, special, onSpecial, ariaLabel }: Props) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  const chosen = multiple ? splitValues(value) : value === '' ? [] : [value];

  const open = () => {
    const r = button.current?.getBoundingClientRect();
    // compact: the box around the button has a border of 1px, and the list is as wide as the box
    const b = compact ? 1 : 0;
    if (r) setAnchor({ left: r.left - b, top: r.top - b, bottom: r.bottom + b, width: r.width + 2 * b });
  };
  const close = (reason: EnumCloseReason) => {
    setAnchor(null);
    if (reason !== 'tab' && reason !== 'blur') button.current?.focus();
  };

  useEffect(() => {
    if (autoFocus) button.current?.focus();
  }, [autoFocus]);

  const onButtonKey = (e: React.KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      open();
    }
  };

  const label = chosen.join(separator);

  return (
    <div className="min-w-0 flex-1">
      <button
        ref={button}
        type="button"
        className={cx(
          compact
            ? 'mono flex h-8 w-full items-center gap-1.5 rounded-md pl-2 pr-[9px] text-left text-[12.5px] text-ink outline-none'
            : 'field flex h-8 w-full items-center gap-1.5 px-2 text-left',
          anchor && 'border-sel-strong shadow-[0_0_0_3px_var(--sel)]',
        )}
        onClick={() => (anchor ? close('pick') : open())}
        onKeyDown={onButtonKey}
        aria-haspopup="listbox"
        aria-expanded={!!anchor}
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
          anchor={anchor}
          specials={specials}
          special={special}
          onSpecial={onSpecial}
          ariaLabel={ariaLabel}
        />
      )}
    </div>
  );
}
