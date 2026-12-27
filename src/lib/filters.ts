import { literal, textSearch, type Column } from '../features/filter_value';
import { quoteIdent } from './engine';
import { ENGINES } from './engineConfig';
import { isSqlExpr, type Cell, type Engine } from './types';

/** Column filters of a table tab ("chips"), turned into the WHERE clause the backend runs. */

export const FILTER_OPS = [
  '=',
  '<>',
  '<',
  '>',
  '<=',
  '>=',
  'contains',
  'not contains',
  'starts with',
  'ends with',
  'LIKE',
  'NOT LIKE',
  'IN',
  'NOT IN',
  'BETWEEN',
  'IS NULL',
  'IS NOT NULL',
  'is empty',
  'is not empty',
] as const;
export type FilterOp = (typeof FILTER_OPS)[number];

/** Operators that take no value */
export const NO_VALUE_OPS: FilterOp[] = ['IS NULL', 'IS NOT NULL', 'is empty', 'is not empty'];

/** Column name of a rule that holds raw SQL instead of column / operator / value */
export const RAW_SQL = '';

export interface FilterRule {
  id: string;
  enabled: boolean;
  /** RAW_SQL: `value` is a SQL condition */
  column: string;
  op: FilterOp;
  value: string;
  /** second value of BETWEEN */
  value2?: string;
}

let ruleSeq = 0;
export function newRule(column: string, op: FilterOp = '=', value = ''): FilterRule {
  return { id: `f${Date.now().toString(36)}${++ruleSeq}`, enabled: true, column, op, value };
}

export { quoteIdent };

/** A string literal; MySQL also treats backslash as an escape character in strings (Postgres and SQLite don't). */
export function stringLiteral(engine: Engine, s: string): string {
  const body = (ENGINES[engine].sql.backslashEscapes ? s.replace(/\\/g, '\\\\') : s).replace(/'/g, "''");
  return `'${body}'`;
}

/** SQL literal for a cell value (filters built from cell values) */
export function cellLiteral(engine: Engine, v: Cell): string {
  if (v === null) return 'NULL';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return ENGINES[engine].sql.booleans[v ? 'true' : 'false'];
  if (isSqlExpr(v)) return v.$expr;
  return stringLiteral(engine, v);
}

const NUMERIC_TYPE = /(?<!po)int|decimal|numeric|float|double|real|year|serial/i;
const NUMBER = /^-?\d+(\.\d+)?$/;
/** Postgres column types that LIKE takes without a cast */
const PG_TEXT_TYPE = /^\s*(text|character varying|varchar|character|char|bpchar|citext|name)\b/i;

/** Postgres number types; others contain `int` too, such as `interval`, `point` and `int4range` */
const PG_NUMBER_TYPE = /^\s*(smallint|integer|bigint|int[248]?|numeric|decimal|real|double precision|float[48]?|(small|big)?serial)\b/i;

/** What a column holds, for the rules in features/filter_value.feature.fel */
export function filterColumn(engine: Engine, type: string | undefined): Column {
  // the brackets can hold anything: enum('point','bit')
  const name = (type ?? '').replace(/\(.*\)/s, '').trim();
  if (name.endsWith(']')) return 'other'; // a Postgres array
  if (/^bool/i.test(name)) return 'boolean';
  if (/^bit\b/i.test(name)) return 'bits';
  if (ENGINES[engine].sql.strictTypes) return PG_TEXT_TYPE.test(name) ? 'text' : PG_NUMBER_TYPE.test(name) ? 'number' : 'other';
  return NUMERIC_TYPE.test(name) ? 'number' : 'other';
}

/** Value literal: numbers stay unquoted in numeric columns, everything else is a quoted string. */
function valueLiteral(engine: Engine, value: string, columnType: string | undefined): string {
  const v = value.trim();
  const facts = { engine, column: filterColumn(engine, columnType), value: NUMBER.test(v) ? 'number' : 'words' } as const;
  return literal(facts) === 'plain' ? v : stringLiteral(engine, value);
}

/** LIKE pattern with % and _ in the value matched literally (escape character `!`, same in MySQL and SQLite) */
function likePattern(engine: Engine, value: string, before: string, after: string): string {
  const escaped = value.replace(/[!%_]/g, (c) => `!${c}`);
  return `${stringLiteral(engine, `${before}${escaped}${after}`)} ESCAPE '!'`;
}

/** Condition for one rule, or null when it is incomplete (e.g. no column, or BETWEEN without both values). */
export function ruleCondition(rule: FilterRule, engine: Engine, columnTypes: Record<string, string> = {}): string | null {
  if (rule.column === RAW_SQL) return rule.value.trim() || null;
  const col = quoteIdent(engine, rule.column);
  const type = columnTypes[rule.column];
  // Postgres: text matching needs a text column (`::text` for numbers, dates, uuid…), and "contains" & co. ignore case
  // like MySQL's default collation does (ILIKE)
  const { like } = ENGINES[engine].sql;
  const textCol = textSearch({ engine, column: filterColumn(engine, type) }) === 'as_text' ? `${col}::text` : col;
  const lit = (v: string) => valueLiteral(engine, v, type);
  const list = (v: string) =>
    v
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x !== '')
      .map(lit);
  switch (rule.op) {
    case 'IS NULL':
    case 'IS NOT NULL':
      return `${col} ${rule.op}`;
    case 'is empty':
      return `(${col} IS NULL OR ${textCol} = '')`;
    case 'is not empty':
      return `(${col} IS NOT NULL AND ${textCol} <> '')`;
    case 'contains':
      return `${textCol} ${like} ${likePattern(engine, rule.value, '%', '%')}`;
    case 'not contains':
      return `${textCol} NOT ${like} ${likePattern(engine, rule.value, '%', '%')}`;
    case 'starts with':
      return `${textCol} ${like} ${likePattern(engine, rule.value, '', '%')}`;
    case 'ends with':
      return `${textCol} ${like} ${likePattern(engine, rule.value, '%', '')}`;
    case 'LIKE':
    case 'NOT LIKE':
      return `${textCol} ${rule.op} ${stringLiteral(engine, rule.value)}`;
    case 'IN':
    case 'NOT IN': {
      const items = list(rule.value);
      return items.length ? `${col} ${rule.op} (${items.join(', ')})` : null;
    }
    case 'BETWEEN':
      return rule.value.trim() !== '' && (rule.value2 ?? '').trim() !== '' ? `${col} BETWEEN ${lit(rule.value)} AND ${lit(rule.value2 ?? '')}` : null;
    default:
      return `${col} ${rule.op} ${lit(rule.value)}`;
  }
}

/** WHERE clause (without the keyword) of the enabled rules joined with AND; null when there is nothing to filter. */
export function compileFilter(rules: FilterRule[], engine: Engine, columnTypes: Record<string, string> = {}): string | null {
  const parts = rules
    .filter((r) => r.enabled)
    .map((r) => ruleCondition(r, engine, columnTypes))
    .filter((c): c is string => !!c);
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0];
  return parts.map((p) => `(${p})`).join(' AND ');
}

/** Short text for a chip: `user_team_id = 90` */
export function ruleLabel(rule: FilterRule): { column: string; op: string; value: string } {
  if (rule.column === RAW_SQL) return { column: 'SQL', op: '', value: rule.value };
  if (NO_VALUE_OPS.includes(rule.op)) return { column: rule.column, op: rule.op, value: '' };
  if (rule.op === 'BETWEEN') return { column: rule.column, op: 'between', value: `${rule.value} – ${rule.value2 ?? ''}` };
  return { column: rule.column, op: rule.op, value: rule.value };
}

/** Rule that matches a cell value exactly (filter by value, foreign key jumps) */
export function ruleForValue(column: string, value: Cell, negate = false): FilterRule {
  if (value === null) return newRule(column, negate ? 'IS NOT NULL' : 'IS NULL');
  const text = typeof value === 'boolean' ? (value ? '1' : '0') : isSqlExpr(value) ? value.$expr : String(value);
  return newRule(column, negate ? '<>' : '=', text);
}
