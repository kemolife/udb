import { largeEditor, loadFile, setDefault, setEmpty, setNull, typedText, type Content } from '../features/cell_edit';
import { enumChoices } from './columns';
import { ENGINE_TYPES } from './engineTypes';
import { isSqlExpr, type Cell, type Engine, type SqlKeyword } from './types';

/** One entry of the value menu next to a field in the row panel */
export type ValueOption =
  | { kind: 'null' }
  | { kind: 'default' }
  | { kind: 'empty' }
  | { kind: 'now'; keyword: SqlKeyword }
  | { kind: 'pretty' }
  | { kind: 'file' };

export interface FieldInfo {
  type: string;
  nullable: boolean;
  primaryKey: boolean;
  autoIncrement: boolean;
  /** the column's default as the database reports it; null = none */
  defaultValue: string | null;
}

/** The SQL keyword for "now" that fits the column type, or null for non-date/time columns. */
export function nowKeyword(type: string): SqlKeyword | null {
  const t = type.toLowerCase();
  if (t.includes('datetime') || t.includes('timestamp')) return 'CURRENT_TIMESTAMP';
  if (t.startsWith('date')) return 'CURRENT_DATE';
  if (t.startsWith('time')) return 'CURRENT_TIME';
  return null;
}

const NUMERIC = /^(tinyint|smallint|mediumint|int|integer|bigint|decimal|numeric|float|double|real|bit|bool|boolean|serial)\b/;

/** Columns that hold text (empty string and files make sense). SQLite columns may have no type at all. */
export function isTextLike(type: string): boolean {
  const t = type.toLowerCase().trim();
  return !NUMERIC.test(t) && !nowKeyword(t) && !t.startsWith('year');
}

/** Valid JSON with new whitespace only: numbers (big IDs, `1.0`), repeated keys and escapes stay as they are written. */
function indentJson(s: string): string {
  const out: string[] = [];
  let depth = 0;
  const newLine = () => out.push('\n', '  '.repeat(depth));
  const isSpace = (c: string) => c === ' ' || c === '\n' || c === '\r' || c === '\t';
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    let end = i + 1;
    if (isSpace(c)) {
      i = end;
      continue;
    }
    if (c === '"') {
      while (s[end] !== '"') end += s[end] === '\\' ? 2 : 1;
      end++;
      out.push(s.slice(i, end));
    } else if (c === '{' || c === '[') {
      while (isSpace(s[end])) end++;
      if (s[end] === '}' || s[end] === ']') out.push(c, s[end++]);
      else {
        out.push(c);
        depth++;
        newLine();
      }
    } else if (c === '}' || c === ']') {
      depth--;
      newLine();
      out.push(c);
    } else if (c === ',') {
      out.push(c);
      newLine();
    } else if (c === ':') out.push(': ');
    else {
      while (end < s.length && !isSpace(s[end]) && !',}]'.includes(s[end])) end++;
      out.push(s.slice(i, end));
    }
    i = end;
  }
  return out.join('');
}

/** Whether `text` looks like a JSON object or array (it may still be invalid) */
export const isJsonContainer = (text: string): boolean => /^\s*[{[]/.test(text);

/** `text` formatted as indented JSON, or null when it is not a JSON object or array. */
export function prettyJson(text: string): string | null {
  return isJsonContainer(text) && jsonError(text) === null ? indentJson(text) : null;
}

/** Columns whose values reach the app as a hex preview, not their content: never edited as text. */
export function isBinaryType(type: string, engine: Engine): boolean {
  return ENGINE_TYPES[engine].binary.test(type);
}

/** JSON columns whose database refuses invalid JSON */
export function needsValidJson(type: string, engine: Engine): boolean {
  return ENGINE_TYPES[engine].checksJson && ENGINE_TYPES[engine].json.test(type);
}

/** Postgres types that hold any text. The others (uuid, inet, arrays…) have a text form of their own. */
const PG_TEXT = /^(text|citext|name|bpchar|"char"|varchar|char|character( varying)?)\s*(\(\d+\))?$/i;

/** What a column holds, for the rules in features/cell_edit.feature.fel */
export function contentOf(type: string, engine: Engine): Content {
  if (enumChoices(type)) return 'choice';
  if (engine === 'postgres' && type.trim().endsWith('[]')) return 'other';
  // MySQL: digits typed into a BIT column are saved as a number (see editedValue)
  if (engine === 'mysql' && /^\s*bit\b/i.test(type)) return 'number';
  if (isBinaryType(type, engine)) return engine === 'sqlite' ? 'maybe_binary' : 'binary';
  if (ENGINE_TYPES[engine].json.test(type)) return 'json';
  if (nowKeyword(type)) return 'time';
  if (!isTextLike(type)) return 'number';
  return engine === 'postgres' && !PG_TEXT.test(type.trim()) ? 'other' : 'text';
}

/** Columns the value editor opens */
export function canOpenInEditor(type: string, engine: Engine): boolean {
  return largeEditor({ content: contentOf(type, engine) }) === 'offered';
}

/** Whether the user can type a value (or pick one) for the cell */
export function canType(type: string, engine: Engine, isNewRow: boolean): boolean {
  return typedText({ engine, content: contentOf(type, engine), row: isNewRow ? 'new' : 'existing' }) === 'accepted';
}

/** Whether the cell can be set to NULL: the same answer for every menu */
export function canSetNull(field: Pick<FieldInfo, 'nullable' | 'primaryKey'>): boolean {
  return setNull({ empty: field.nullable ? 'allowed' : 'forbidden', key: field.primaryKey ? 'part_of_key' : 'ordinary' }) === 'offered';
}

/** Whether two cells hold the same value: NULL only equals NULL, an SQL expression only the same expression. */
export function sameCell(a: Cell, b: Cell): boolean {
  if (a === null || b === null) return a === b;
  if (isSqlExpr(a) || isSqlExpr(b)) return isSqlExpr(a) && isSqlExpr(b) && a.$expr === b.$expr;
  return String(a) === String(b);
}

/**
 * Line breaks of a text. The value editor's text area only knows \n: 'crlf' text gets its \r\n back afterwards, and
 * 'mixed' text (or a lone \r) must keep its \r as characters, since the breaks can't be told apart later.
 */
export function lineBreaks(text: string): 'lf' | 'crlf' | 'mixed' {
  if (!text.includes('\r')) return 'lf';
  return /[\r\n]/.test(text.replace(/\r\n/g, '')) ? 'mixed' : 'crlf';
}

/** How the value editor shows a value: JSON for JSON columns and text holding a JSON object or array. */
export function editorMode(type: string, text: string, engine: Engine): 'json' | 'text' {
  return ENGINE_TYPES[engine].json.test(type) || (isJsonContainer(text) && jsonError(text) === null) ? 'json' : 'text';
}

/** The JSON.parse error of `text`, or null when it parses (or is empty). */
export function jsonError(text: string): string | null {
  if (!text.trim()) return null;
  try {
    JSON.parse(text);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** The menu entries a field offers, in display order. */
export function valueOptions(field: FieldInfo, engine: Engine, isNewRow: boolean, value: Cell): ValueOption[] {
  const out: ValueOption[] = [];
  const cell = { engine, content: contentOf(field.type, engine), row: isNewRow ? 'new' : 'existing' } as const;
  if (canSetNull(field)) out.push({ kind: 'null' });
  const hasDefault = field.defaultValue != null || field.autoIncrement;
  if (setDefault({ ...cell, empty: field.nullable ? 'allowed' : 'forbidden', default: hasDefault ? 'stated' : 'none' }) === 'offered') out.push({ kind: 'default' });
  if (setEmpty(cell) === 'offered') out.push({ kind: 'empty' });
  const now = cell.content === 'time' ? nowKeyword(field.type) : null;
  if (now) out.push({ kind: 'now', keyword: now });
  const pretty = typeof value === 'string' ? prettyJson(value) : null;
  if (pretty !== null && pretty !== value) out.push({ kind: 'pretty' });
  if (loadFile(cell) === 'offered') out.push({ kind: 'file' });
  return out;
}

/** NULL and DEFAULT: the values a value menu (ENUM / SET) offers besides the type's own */
export type SpecialValue = 'null' | 'default';

/** The NULL / DEFAULT entries of a value menu, by the same rules as the row panel's ⋯ menu */
export function specialValues(field: FieldInfo, engine: Engine, isNewRow: boolean): SpecialValue[] {
  return valueOptions(field, engine, isNewRow, null).flatMap((o) => (o.kind === 'null' || o.kind === 'default' ? [o.kind] : []));
}

/** Which of them a cell holds, or null for an ordinary value */
export function specialOf(v: Cell): SpecialValue | null {
  if (v === null) return 'null';
  return isSqlExpr(v) && v.$expr.toUpperCase() === 'DEFAULT' ? 'default' : null;
}

/** The cell value an entry sets */
export const specialCell = (s: SpecialValue): Cell => (s === 'null' ? null : { $expr: 'DEFAULT' });

export const SPECIAL_LABEL: Record<SpecialValue, string> = { null: 'NULL', default: 'DEFAULT' };
