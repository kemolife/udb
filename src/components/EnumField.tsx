import { ChevronDown } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { textCellEdit } from '../lib/cellEdit';
import { isSqlExpr, type Cell } from '../lib/types';
import { cx } from '../lib/ui';
import EnumList, { currentIndex, enumItems } from './EnumList';
import type { SpecialValue } from '../lib/fieldValues';

/** An ENUM field: shows the value; a click (or Enter, Space, ↓) opens the same list of values as the grid */
export default function EnumField({ name, choices, specials, value, placeholder, className, onCommit }: { name: string; choices: string[]; specials: SpecialValue[]; value: Cell; placeholder: string; className: string; onCommit: (v: Cell) => void }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = useMemo(() => enumItems(choices, specials), [choices, specials]);
  const isDefault = isSqlExpr(value) && value.$expr.toUpperCase() === 'DEFAULT';
  const special = value === null || isSqlExpr(value);
  const current = currentIndex(items, value === null ? { special: 'null' } : isDefault ? { special: 'default' } : special ? null : { value: String(value) });
  const open = () => button.current && setAnchor(button.current.getBoundingClientRect());
  const close = useCallback(() => {
    setAnchor(null);
    button.current?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <button
        ref={button}
        type="button"
        className={cx(className, 'flex h-7 cursor-pointer items-center justify-between gap-1 text-left', anchor && 'border-sel-strong bg-surface', special && 'text-[var(--null-faint)]')}
        onClick={() => (anchor ? close() : open())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            open();
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={!!anchor}
        aria-label={name}
        data-testid="enum-field"
      >
        <span className="truncate">{special ? placeholder : String(value) === '' ? '(empty)' : String(value)}</span>
        <ChevronDown size={13} className="shrink-0 text-ink-3" />
      </button>
      {anchor && (
        <EnumList
          items={items}
          current={current}
          anchor={anchor}
          onCancel={close}
          owner={button.current}
          onPick={(it) => {
            close();
            // the grid's pick rule: nothing to write when the pick is the value it already holds
            const edit = textCellEdit({ data: it.value ?? '', enumPicked: it.special ?? 'value' }, value);
            if (edit && 'value' in edit) onCommit(edit.value);
          }}
        />
      )}
    </>
  );
}
