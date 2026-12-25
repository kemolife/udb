// Compiled by `fel feature build` from cell_edit.feature.fel. Edit the feature, not this file.
// What the user may put into a table cell, and which menu entries uDB offers for it.

import type { Engine } from './app';
export type { Engine };

export type Content = 'text' | 'json' | 'number' | 'time' | 'choice' | 'binary' | 'maybe_binary' | 'other';

export type Row = 'existing' | 'new';

export type Empty = 'allowed' | 'forbidden';

export type Key = 'part_of_key' | 'ordinary';

export type Default = 'stated' | 'none';

export type TypedText = 'accepted' | 'refused';

export type LargeEditor = 'offered' | 'hidden';

export type SetNull = 'offered' | 'hidden';

export type SetDefault = 'offered' | 'hidden';

export type SetEmpty = 'offered' | 'hidden';

export type LoadFile = 'offered' | 'hidden';

const is = (value: string, option: string): boolean => value === option;

export interface TypedTextInput {
  engine: Engine;
  content: Content;
  row: Row;
}

export function typedText(input: TypedTextInput): TypedText {
  // not_binary: The app has the whole value. For `maybe_binary` the SQLite driver looks at the row itself and asks again.
  if (!is(input.content, 'binary')) return 'accepted';
  // existing_binary: The app only has a short preview of a binary value. Saving it would replace the content.
  if (is(input.content, 'binary') && is(input.row, 'existing')) return 'refused';
  // new_binary: A new row has no content that could be lost.
  if (is(input.content, 'binary') && is(input.row, 'new') && (is(input.engine, 'mysql') || is(input.engine, 'sqlite'))) return 'accepted';
  // new_binary_postgres: PostgreSQL has always refused this in uDB. MySQL and SQLite accept it.
  return 'refused';
}

export interface LargeEditorInput {
  content: Content;
}

export function largeEditor(input: LargeEditorInput): LargeEditor {
  // long_values: These values can be long.
  if (is(input.content, 'text') || is(input.content, 'json') || is(input.content, 'other')) return 'offered';
  // short_or_binary: The value is short, comes from a menu or is only a preview.
  return 'hidden';
}

export interface SetNullInput {
  empty: Empty;
  key: Key;
}

export function setNull(input: SetNullInput): SetNull {
  // null_fits: The column may be empty.
  if (is(input.empty, 'allowed') && is(input.key, 'ordinary')) return 'offered';
  // null_forbidden: The database would refuse NULL.
  if (is(input.empty, 'forbidden')) return 'hidden';
  // null_in_key: A row is found by its key, so the key is never empty.
  return 'hidden';
}

export interface SetDefaultInput {
  engine: Engine;
  row: Row;
  empty: Empty;
  default: Default;
}

export function setDefault(input: SetDefaultInput): SetDefault {
  // no_default: There is no default to use.
  if (is(input.default, 'none') && is(input.empty, 'forbidden')) return 'hidden';
  // sqlite_existing_row: SQLite cannot set an existing value back to its default.
  if (is(input.engine, 'sqlite') && is(input.row, 'existing')) return 'hidden';
  // default_exists: The column has a default. Without a stated one it is NULL.
  return 'offered';
}

export interface SetEmptyInput {
  engine: Engine;
  content: Content;
  row: Row;
}

export function setEmpty(input: SetEmptyInput): SetEmpty {
  const typedTextValue = typedText(input);
  // empty_text: An empty text is a valid value here.
  if (is(typedTextValue, 'accepted') && (is(input.content, 'text') || is(input.content, 'binary') || is(input.content, 'maybe_binary'))) return 'offered';
  // empty_json_sqlite: SQLite takes any text in a JSON column.
  if (is(input.content, 'json') && is(input.engine, 'sqlite')) return 'offered';
  // empty_json: An empty text is not valid JSON, so the database would refuse it.
  if (is(input.content, 'json') && (is(input.engine, 'mysql') || is(input.engine, 'postgres'))) return 'hidden';
  // empty_makes_no_sense: An empty text is not a value of this type.
  if (is(input.content, 'number') || is(input.content, 'time') || is(input.content, 'choice') || is(input.content, 'other')) return 'hidden';
  // empty_binary: Text cannot be saved into this cell.
  return 'hidden';
}

export interface LoadFileInput {
  engine: Engine;
  content: Content;
  row: Row;
}

export function loadFile(input: LoadFileInput): LoadFile {
  const typedTextValue = typedText(input);
  // file_as_text: The text of the file becomes the value.
  if (is(typedTextValue, 'accepted') && (is(input.content, 'text') || is(input.content, 'json') || is(input.content, 'other') || is(input.content, 'binary') || is(input.content, 'maybe_binary'))) return 'offered';
  // file_makes_no_sense: These values are short or come from a menu.
  if (is(input.content, 'number') || is(input.content, 'time') || is(input.content, 'choice')) return 'hidden';
  // file_binary: Text cannot be saved into this cell.
  return 'hidden';
}
