import { enumChoices } from './columns';
import type { Cell, Engine, ResultColumn, SqlKeyword, TableStructure } from './types';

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

/**
 * FieldInfo of each result column, by index: from the table structure, or loose defaults (any type, NULL allowed)
 * for a column the structure does not have. The grid and the row panel both use it, so they agree.
 */
export function fieldInfos(columns: ResultColumn[], structure: TableStructure | null): FieldInfo[] {
  const byName = new Map(structure?.columns.map((c) => [c.name, c]) ?? []);
  return columns.map((c) => {
    const s = byName.get(c.name);
    return {
      type: s?.dataType ?? c.typeName,
      nullable: s?.nullable ?? true,
      primaryKey: !!s?.primaryKey,
      autoIncrement: !!s?.autoIncrement,
      defaultValue: s?.defaultValue ?? null,
    };
  });
}

/** NULL and DEFAULT: the values an ENUM list offers below its own, when the column allows them */
export type SpecialValue = Extract<ValueOption['kind'], 'null' | 'default'>;

/** The NULL / DEFAULT entries among a field's value options, in menu order. */
export function specialValues(options: ValueOption[]): SpecialValue[] {
  return options.flatMap((o) => (o.kind === 'null' || o.kind === 'default' ? [o.kind] : []));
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
  const parsed = parseJsonContainer(text);
  return parsed === undefined ? null : JSON.stringify(parsed, null, 2);
}

/** Whether `text` is a JSON object or array: a parse without the indent. */
export function isJsonContainer(text: string): boolean {
  return parseJsonContainer(text) !== undefined;
}

function parseJsonContainer(text: string): unknown {
  const s = text.trim();
  if (!(s.startsWith('{') || s.startsWith('['))) return undefined;
  try {
    return JSON.parse(s) as unknown;
  } catch {
    return undefined;
  }
}

/** Columns whose values reach the app as a `0x…` preview, not their content: never edited as text. */
export function isBinaryType(type: string): boolean {
  return /^\s*((tiny|medium|long)?blob|(var)?binary|bit\b|geometry|point|linestring|polygon|multi(point|linestring|polygon)|geometrycollection)/i.test(type);
}

/** Columns the value editor opens: text and JSON. ENUM picks from a list, and binary values are only a 0x… preview. */
export function canOpenInEditor(type: string): boolean {
  return enumChoices(type) === null && isTextLike(type) && !isBinaryType(type);
}

/** How the value editor shows a value: JSON for JSON columns and text holding a JSON object or array. */
export function editorMode(type: string, text: string): 'json' | 'text' {
  return /^\s*json\b/i.test(type) || isJsonContainer(text) ? 'json' : 'text';
}

/** The menu entries a field offers, in display order. */
export function valueOptions(field: FieldInfo, engine: Engine, isNewRow: boolean, value: Cell): ValueOption[] {
  const out: ValueOption[] = [];
  if (field.nullable && !field.primaryKey) out.push({ kind: 'null' });
  // SQLite can't set DEFAULT in an UPDATE; for a new row it simply leaves the column out
  const hasDefault = field.defaultValue != null || field.autoIncrement || field.nullable;
  if (hasDefault && (engine === 'mysql' || isNewRow)) out.push({ kind: 'default' });
  if (isTextLike(field.type)) out.push({ kind: 'empty' });
  const now = nowKeyword(field.type);
  if (now) out.push({ kind: 'now', keyword: now });
  // only when indenting changes the text (the row panel builds these once per value, not on each render)
  if (typeof value === 'string') {
    const pretty = prettyJson(value);
    if (pretty !== null && pretty !== value) out.push({ kind: 'pretty' });
  }
  if (isTextLike(field.type)) out.push({ kind: 'file' });
  return out;
}
