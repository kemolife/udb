// Compiled by `fel feature build` from table_editing.feature.fel. Edit the feature, not this file.
// When the rows of an open table can be edited, and what the user reads if they cannot.

export type Kind = 'table' | 'view';

export type Key = 'complete' | 'missing' | 'unknown';

export type Writes = 'allowed' | 'refused';

export type Editing = 'on' | 'off';

export type Note = 'none' | 'view' | 'no_primary_key' | 'locked';

const is = (value: string, option: string): boolean => value === option;

export interface EditingInput {
  kind: Kind;
  key: Key;
  writes: Writes;
}

export function editing(input: EditingInput): Editing {
  // row_can_be_found: The primary key says which row to change.
  if (is(input.kind, 'table') && is(input.key, 'complete') && is(input.writes, 'allowed')) return 'on';
  // no_key: Without the whole primary key a change could reach other rows.
  if (is(input.key, 'missing') || is(input.key, 'unknown')) return 'off';
  // views: A view has no rows of its own.
  if (is(input.kind, 'view')) return 'off';
  // no_writes: The server refuses changes from this tab until the user unlocks writes.
  return 'off';
}

export interface NoteInput {
  kind: Kind;
  key: Key;
  writes: Writes;
}

export function note(input: NoteInput): Note {
  const editingValue = editing(input);
  // editable: There is nothing to explain.
  if (is(editingValue, 'on')) return 'none';
  // loading: uDB does not know the reason yet.
  if (is(input.kind, 'table') && is(input.key, 'unknown')) return 'none';
  // view_note: A view stays read-only whatever the user does.
  if (is(input.kind, 'view')) return 'view';
  // key_note: Unlocking writes would not help, so the key is the reason to show.
  if (is(input.kind, 'table') && is(input.key, 'missing')) return 'no_primary_key';
  // lock_note: The user can change this with Unlock writes.
  return 'locked';
}
