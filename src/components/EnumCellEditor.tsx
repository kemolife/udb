import { GridCellKind, type ProvideEditorComponent, type TextCell } from '@glideapps/glide-data-grid';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../lib/ui';

/** NULL / DEFAULT, offered below the values when the column allows them */
export type EnumSpecial = 'null' | 'default';

/** A text cell of an ENUM column: carries the values to pick from */
export type EnumTextCell = TextCell & {
  enumChoices?: string[];
  /** NULL / DEFAULT this cell may be set to */
  enumSpecials?: EnumSpecial[];
  /** the cell holds NULL or DEFAULT now (its `data` is then empty) */
  enumCurrent?: EnumSpecial | null;
  /** set by the editor when NULL or DEFAULT was picked */
  enumPicked?: EnumSpecial;
};

interface Item {
  label: string;
  value?: string;
  special?: EnumSpecial;
}

const SPECIAL_LABEL: Record<EnumSpecial, string> = { null: 'NULL', default: 'DEFAULT' };

export function enumItems(cell: EnumTextCell): Item[] {
  return [
    ...(cell.enumChoices ?? []).map((v) => ({ label: v === '' ? '(empty)' : v, value: v })),
    ...(cell.enumSpecials ?? []).map((k) => ({ label: SPECIAL_LABEL[k], special: k })),
  ];
}

function isCurrent(cell: EnumTextCell, item: Item): boolean {
  return cell.enumCurrent ? item.special === cell.enumCurrent : item.value === cell.data;
}

/** Index of the item to start on: the one typed to open the editor, else the current value */
export function startIndex(items: Item[], cell: EnumTextCell, typed?: string): number {
  if (typed) {
    const t = typed.toLowerCase();
    const hit = items.findIndex((it) => it.label.toLowerCase().startsWith(t));
    if (hit >= 0) return hit;
  }
  return Math.max(0, items.findIndex((it) => isCurrent(cell, it)));
}

/** Grid editor for ENUM cells: the column's values, then NULL / DEFAULT. Arrows move, Enter or click picks, Escape cancels. */
export const EnumCellEditor: ProvideEditorComponent<EnumTextCell> = ({ value, initialValue, onFinishedEditing, target }) => {
  const items = enumItems(value);
  const [active, setActive] = useState(() => startIndex(items, value, initialValue));
  const listRef = useRef<HTMLDivElement>(null);
  // The list draws its own box at the cell (the grid's editor box stays empty): opens over the cell, flips up near the bottom
  const [pos, setPos] = useState({ left: target.x, top: target.y });
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const margin = 8;
    let top = target.y;
    if (top + height > window.innerHeight - margin) top = Math.max(margin, target.y + target.height - height);
    const left = Math.max(margin, Math.min(target.x, window.innerWidth - width - margin));
    setPos({ left, top });
    // placed once, when it opens: nothing behind it scrolls while it is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // like a macOS menu: while the list is open, the grid and the page behind it do not scroll (the list itself still does)
  useEffect(() => {
    const block = (e: WheelEvent) => {
      if (!(e.target instanceof Node && listRef.current?.contains(e.target))) e.preventDefault();
    };
    window.addEventListener('wheel', block, { capture: true, passive: false });
    return () => window.removeEventListener('wheel', block, { capture: true });
  }, []);
  // letters typed while the list is open jump to the next item starting with them
  const typed = useRef({ text: '', at: 0 });

  useEffect(() => listRef.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const pick = (i: number, movement: readonly [-1 | 0 | 1, -1 | 0 | 1] = [0, 0]) => {
    const it = items[i];
    if (!it) return onFinishedEditing(undefined, movement);
    const data = it.value ?? '';
    onFinishedEditing({ ...value, kind: GridCellKind.Text, data, displayData: data, enumPicked: it.special }, movement);
  };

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
    // Escape falls through: the grid closes the editor without saving
  };

  return createPortal(
    <div
      ref={listRef}
      role="listbox"
      tabIndex={-1}
      aria-activedescendant={`enum-opt-${active}`}
      // click-outside-ignore: the grid treats clicks here as inside its editor
      className="click-outside-ignore fade-in fixed z-[1001] max-h-[260px] overflow-y-auto rounded-lg border border-line-strong bg-surface-2 py-1 text-[12px] shadow-[var(--shadow)] outline-none"
      style={{ left: pos.left, top: pos.top, minWidth: Math.max(140, target.width) }}
      onKeyDown={onKeyDown}
      data-testid="enum-cell-editor"
    >
      {items.map((it, i) => {
        const current = isCurrent(value, it);
        return (
          <Fragment key={it.special ?? `v:${it.value}`}>
            {/* a line between the values and NULL / DEFAULT */}
            {it.special && i > 0 && !items[i - 1].special && <div className="mx-2 my-1 h-px bg-line" role="separator" />}
            <div
              id={`enum-opt-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === active}
              className={cx(
                'mono flex cursor-pointer items-center gap-2 px-2.5 py-1',
                i === active ? 'bg-sel text-ink' : it.special ? 'text-ink-3' : 'text-ink-2',
                current && 'font-semibold',
              )}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(i)}
            >
              <span className="w-2 shrink-0 text-accent">{current ? '✓' : ''}</span>
              <span className="truncate">{it.label}</span>
            </div>
          </Fragment>
        );
      })}
    </div>,
    document.getElementById('portal') ?? document.body,
  );
};
