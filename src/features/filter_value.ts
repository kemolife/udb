// Compiled by `fel feature build` from filter_value.feature.fel. Edit the feature, not this file.
// How a table filter compares a column with the text that the user typed.

import type { Engine } from './app';
export type { Engine };

export type Column = 'number' | 'boolean' | 'bits' | 'text' | 'other';

export type Value = 'number' | 'words';

export type Literal = 'plain' | 'quoted';

export type TextSearch = 'direct' | 'as_text';

const is = (value: string, option: string): boolean => value === option;

export interface LiteralInput {
  engine: Engine;
  column: Column;
  value: Value;
}

export function literal(input: LiteralInput): Literal {
  // number_in_number_column: PostgreSQL refuses '1.5' for a whole-number column, but it can compare the column with 1.5.
  if (is(input.column, 'number') && is(input.value, 'number')) return 'plain';
  // zero_or_one: MySQL and SQLite keep these values as numbers.
  if ((is(input.column, 'boolean') || is(input.column, 'bits')) && is(input.value, 'number') && (is(input.engine, 'mysql') || is(input.engine, 'sqlite'))) return 'plain';
  // postgres_boolean_or_bits: PostgreSQL cannot compare them with a number, but it reads '1'.
  if ((is(input.column, 'boolean') || is(input.column, 'bits')) && is(input.engine, 'postgres')) return 'quoted';
  // not_a_number_column: The database turns the text into the type of the column. A number would be an error for a PostgreSQL interval, range or array.
  if (is(input.column, 'text') || is(input.column, 'other')) return 'quoted';
  // words: Only a number can go without quotes.
  return 'quoted';
}

export interface TextSearchInput {
  engine: Engine;
  column: Column;
}

export function textSearch(input: TextSearchInput): TextSearch {
  // postgres_not_text: LIKE in PostgreSQL works only with text.
  if (is(input.engine, 'postgres') && !is(input.column, 'text')) return 'as_text';
  // postgres_text: The column is text already.
  if (is(input.engine, 'postgres') && is(input.column, 'text')) return 'direct';
  // other_engines: These databases turn the column into text themselves.
  return 'direct';
}
