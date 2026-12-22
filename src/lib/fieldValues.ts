import { enumChoices } from './columns';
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

/** `text` formatted as indented JSON, or null when it is not a JSON object or array. */
export function prettyJson(text: string): string | null {
  const s = text.trim();
  if (!(s.startsWith('{') || s.startsWith('['))) return null;
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return null;
  }
}

/** Columns whose values reach the app as a `0x…` preview, not their content: never edited as text. */
export function isBinaryType(type: string): boolean {
  return /^\s*((tiny|medium|long)?blob|(var)?binary|bit\b|geometry|point|linestring|polygon|multi(point|linestring|polygon)|geometrycollection)/i.test(type);
}

/** Columns the value editor opens: text and JSON. ENUM and SET pick from a menu, and binary values are only a 0x… preview. */
export function canOpenInEditor(type: string): boolean {
  return !enumChoices(type) && isTextLike(type) && !isBinaryType(type);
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
export function editorMode(type: string, text: string): 'json' | 'text' {
  return /^\s*json\b/i.test(type) || prettyJson(text) !== null ? 'json' : 'text';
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
  if (field.nullable && !field.primaryKey) out.push({ kind: 'null' });
  // SQLite can't set DEFAULT in an UPDATE; for a new row it simply leaves the column out (MySQL and Postgres can)
  const hasDefault = field.defaultValue != null || field.autoIncrement || field.nullable;
  if (hasDefault && (engine !== 'sqlite' || isNewRow)) out.push({ kind: 'default' });
  if (isTextLike(field.type)) out.push({ kind: 'empty' });
  const now = nowKeyword(field.type);
  if (now) out.push({ kind: 'now', keyword: now });
  if (typeof value === 'string' && prettyJson(value) !== null && prettyJson(value) !== value) out.push({ kind: 'pretty' });
  if (isTextLike(field.type)) out.push({ kind: 'file' });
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
