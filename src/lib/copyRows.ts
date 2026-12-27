import { editedValue, rowKeyString, setCell, type Changes } from './changes';
import { isBooleanType } from './columns';
import { ENGINES } from './engineConfig';
import { contentOf, isBinaryType, isTextLike } from './fieldValues';
import type { Cell, ColumnInfo, Engine, RowValues } from './types';

/** MySQL shows BIT(2) and longer as hex. Saved as text, that is another value or an error. */
function isBitHex(type: string, value: Cell, engine: Engine): boolean {
  return typeof value === 'string' && /^0x/i.test(value) && contentOf(type, engine) === 'number';
}

/** The app only has a cut hex preview of this value: writing it back would store the preview */
export function isPreview(type: string, value: Cell, engine: Engine): boolean {
  return value !== null && (isBinaryType(type, engine) || isBitHex(type, value, engine) || (typeof value === 'string' && !!ENGINES[engine].types.blobText?.test(value)));
}

/** The values of a copy of a row, without its primary key (a repeated one can't be saved). `left` names the binary columns that could not be copied. */
export function duplicateValues(columns: ColumnInfo[], engine: Engine, valueOf: (column: string) => Cell | undefined): { values: RowValues; left: string[] } {
  const values: RowValues = {};
  const left: string[] = [];
  for (const c of columns) {
    const v = valueOf(c.name);
    if (v === undefined || c.primaryKey || c.autoIncrement || c.generated) continue;
    if (isPreview(c.dataType, v, engine)) left.push(c.name);
    else values[c.name] = v;
  }
  return { values, left };
}

/** Rows and cells of what is on the clipboard: a table (spreadsheet, this grid, tab separated text), else one text. */
export function parseClipboard(html: string, text: string): string[][] {
  const table = html ? new DOMParser().parseFromString(html, 'text/html').querySelector('table') : null;
  if (table) {
    const rows = [...table.rows].map((tr) =>
      [...tr.cells].map((td) => {
        // the grid's own copy keeps the exact value here
        const raw = td.getAttribute('gdg-raw-value');
        if (raw !== null) return raw;
        td.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
        return (td.textContent ?? '').replace(/\u00a0/g, ' ');
      }),
    );
    if (rows.some((r) => r.length > 1) || rows.length > 1) return rows.filter((r) => r.length);
  }
  if (!text) return [];
  // only text with the same number of tabs in every line is a table: several lines of a note or of JSON belong in one cell
  const lines = text.replace(/\r?\n$/, '').split(/\r?\n/);
  const tabs = lines[0].split('\t').length;
  return tabs > 1 && lines.every((l) => l.split('\t').length === tabs) ? lines.map((l) => l.split('\t')) : [[text]];
}

export interface PasteInto {
  engine: Engine;
  /** every column of the table */
  structure: ColumnInfo[];
  /** shown columns from the target cell to the right */
  columns: string[];
  /** first row that is written */
  row: number;
  /** rows loaded from the database; the unsaved new rows come after them */
  loaded: number;
  /** primary key of a loaded row; null: it can't be edited */
  keyOf: (row: number) => RowValues | null;
  /** a loaded value, without unsaved edits */
  original: (row: number, column: string) => Cell;
  /** id for a row that is added */
  nextId: () => string;
}

/**
 * Writes pasted cells over the rows from the target on; rows that don't fit are added as new ones.
 * A primary key that another row already has is left out.
 * `left`: columns not written (binary, generated). `cut`: the pasted table is wider than the grid from there on.
 */
export function pasteCells(c: Changes, table: string[][], p: PasteInto): { changes: Changes; left: string[]; cut: boolean } {
  const info = new Map(p.structure.map((s) => [s.name, s]));
  const keys = p.structure.filter((s) => s.primaryKey).map((s) => s.name);
  // "Copy as TSV" puts the column names first
  const header = table.length > 1 && table[0].every((v, i) => v === p.columns[i]);
  const rows = header ? table.slice(1) : table;
  const left = new Set<string>();
  /** a row's primary key as text, null while a part of it is missing */
  const keyText = (value: (name: string) => Cell | undefined) => {
    const parts = keys.map(value);
    return !parts.length || parts.some((v) => v == null) ? null : JSON.stringify(parts.map(String));
  };
  const taken = new Set<string | null>(c.inserts.map((i) => keyText((name) => i.values[name])));
  for (let r = 0; r < p.loaded; r++) taken.add(keyText((name) => p.original(r, name)));
  const inserts = [...c.inserts];
  let changes = c;
  rows.forEach((cells, i) => {
    const row = p.row + i;
    const isNew = row >= p.loaded;
    const key = isNew ? null : p.keyOf(row);
    if (!isNew && (!key || changes.deletes[rowKeyString(key)])) return;
    const values: RowValues = {};
    cells.slice(0, p.columns.length).forEach((text, n) => {
      const name = p.columns[n];
      const col = info.get(name);
      if (!col) return;
      const original = isNew ? null : p.original(row, name);
      if (col.generated || isBinaryType(col.dataType, p.engine) || isPreview(col.dataType, original, p.engine) || isBitHex(col.dataType, text, p.engine)) {
        if (text !== '') left.add(name);
        return;
      }
      if (text === '') {
        // an empty cell: a new row keeps the column's default, NULL stays NULL, and a number or date is cleared
        if (!isNew && original !== null) values[name] = isTextLike(col.dataType) || !col.nullable ? '' : null;
        return;
      }
      const bool = isBooleanType(col.dataType) && /^(true|false)$/i.test(text) ? (/^true$/i.test(text) ? '1' : '0') : text;
      values[name] = editedValue(p.engine, col.dataType, bool);
    });
    const at = row - p.loaded;
    if (keys.some((k) => k in values)) {
      const before = (name: string) => (isNew ? inserts[at]?.values[name] : p.original(row, name));
      const next = keyText((name) => values[name] ?? before(name));
      if (next !== keyText(before) && taken.has(next)) for (const k of keys) delete values[k];
      else taken.add(next);
    }
    if (!isNew) {
      for (const [name, v] of Object.entries(values)) changes = setCell(changes, key!, name, v, p.original(row, name));
      return;
    }
    if (at < inserts.length) inserts[at] = { ...inserts[at], values: { ...inserts[at].values, ...values } };
    else inserts.push({ id: p.nextId(), values });
  });
  return { changes: { ...changes, inserts }, left: [...left], cut: rows.some((r) => r.length > p.columns.length) };
}
