import { GridCellKind, type CustomCell, type CustomRenderer, type ProvideEditorComponent } from '@glideapps/glide-data-grid';
import { createContext, useContext, useEffect, useRef } from 'react';
import type { EnumChoices } from '../lib/columns';
import { specialCell, specialOf, type SpecialValue } from '../lib/fieldValues';
import { isSqlExpr, type Cell } from '../lib/types';
import { EnumList, splitValues, toggleValue, type EnumCloseReason } from './EnumMenu';

/** Room for the ⌄ at the right edge of an editable ENUM / SET cell */
export const CHEVRON_W = 18;

export interface EnumCellData {
  kind: 'enum-cell';
  /** the cell's value: a string, NULL or DEFAULT (an edit from the menu can be any of them) */
  value: Cell;
  /** what the cell shows (— for NULL, DEFAULT faint…) */
  display: string;
  choices: EnumChoices;
  /** NULL / DEFAULT entries the column allows (by the row panel's rules) */
  specials: readonly SpecialValue[];
  /** the mouse is on the ⌄: drawn brighter, and a click opens the menu */
  hot: boolean;
}
export type EnumCell = CustomCell<EnumCellData>;

export const isEnumCell = (cell: { kind: GridCellKind; data?: unknown }): cell is EnumCell =>
  cell.kind === GridCellKind.Custom && (cell.data as EnumCellData | undefined)?.kind === 'enum-cell';

/**
 * Changes whenever the grid's rows do (a reload, a page change): an open menu then closes without editing,
 * so it never writes into a row that took the place of the one it was opened on.
 */
export const GridRowsVersion = createContext<unknown>(null);

/** Is x (from the cell's left edge) on the ⌄? */
export const onChevron = (localX: number, width: number) => localX >= width - CHEVRON_W - 6;

/** The cell's value menu: glide opens it as the cell's overlay editor and positions it; edits go through onCellEdited */
const EnumCellEditor: ProvideEditorComponent<EnumCell> = ({ value: cell, onChange, onFinishedEditing, target, initialValue }) => {
  const d = cell.data;
  const text = typeof d.value === 'string' ? d.value : '';
  const chosen = d.choices.multiple ? splitValues(text) : text === '' ? [] : [text];
  const withValue = (value: Cell): EnumCell => {
    const display = value === null ? '' : isSqlExpr(value) ? value.$expr : String(value);
    return { ...cell, copyData: typeof value === 'string' ? value : '', data: { ...d, value, display } };
  };

  // the edit ends once: a pick of NULL / DEFAULT also closes the list, which reports it again
  const done = useRef(false);
  const finish = (v: EnumCell | undefined) => {
    if (done.current) return;
    done.current = true;
    onFinishedEditing(v, [0, 0]);
  };

  const rows = useContext(GridRowsVersion);
  const openedOn = useRef(rows);
  useEffect(() => {
    if (rows !== openedOn.current && !done.current) {
      done.current = true;
      onFinishedEditing(undefined, [0, 0]);
    }
  }, [rows, onFinishedEditing]);

  const onClose = (reason: EnumCloseReason) => {
    // one value: the pick already finished the edit; several: the ticks are kept unless Esc
    if (reason === 'pick' && !d.choices.multiple) return;
    finish(d.choices.multiple && reason !== 'escape' ? cell : undefined);
  };
  return (
    <EnumList
      options={d.choices.values}
      chosen={chosen}
      multiple={d.choices.multiple}
      onChoose={(o) => (d.choices.multiple ? onChange(withValue(toggleValue(d.choices.values, chosen, o).join(','))) : finish(withValue(o)))}
      specials={d.specials}
      special={specialOf(d.value)}
      onSpecial={(sp) => finish(withValue(specialCell(sp)))}
      onClose={onClose}
      anchor={{ left: target.x, top: target.y, bottom: target.y + target.height, width: target.width }}
      initialText={initialValue}
      ariaLabel="Value"
    />
  );
};

/** Draws the value like a text cell, with a ⌄ when it can be edited; paste and Delete edit it like text */
export const enumCellRenderer: CustomRenderer<EnumCell> = {
  kind: GridCellKind.Custom,
  isMatch: (cell): cell is EnumCell => (cell.data as EnumCellData | undefined)?.kind === 'enum-cell',
  draw: ({ ctx, theme, rect }, cell) => {
    const d = cell.data;
    const pad = theme.cellHorizontalPadding;
    const chevron = !cell.readonly;
    const room = rect.width - 2 * pad - (chevron ? CHEVRON_W - 4 : 0);
    const midY = rect.y + rect.height / 2;
    ctx.save();
    ctx.font = theme.baseFontFull;
    ctx.fillStyle = theme.textDark;
    ctx.textBaseline = 'middle';
    ctx.fillText(fit(ctx, d.display, room), rect.x + pad, midY + 0.5);
    if (chevron) {
      const cx = rect.x + rect.width - CHEVRON_W / 2 - 4;
      ctx.strokeStyle = d.hot ? theme.textDark : theme.textLight;
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 3.5, midY - 1.5);
      ctx.lineTo(cx, midY + 2);
      ctx.lineTo(cx + 3.5, midY - 1.5);
      ctx.stroke();
    }
    ctx.restore();
    return true;
  },
  measure: (ctx, cell, theme) => ctx.measureText(cell.data.display).width + 2 * theme.cellHorizontalPadding + CHEVRON_W,
  provideEditor: () => ({ editor: EnumCellEditor, disablePadding: true, disableStyling: true }),
  onPaste: (val, data) => ({ ...data, value: val, display: val }),
  onDelete: (cell) => ({ ...cell, copyData: '', data: { ...cell.data, value: '', display: '' } }),
};

/** `text` cut with … to fit `width` */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= width) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo)}…`;
}
