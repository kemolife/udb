// Compiled by `fel feature build` from ai_access.feature.fel. Edit the feature, not this file.
// What Claude and the `udb` command may do with a connection.

import type { Environment } from './app';
export type { Environment };

export type Caller = 'chat' | 'udb';

export type Setting = 'not_set' | 'data' | 'schema' | 'off';

export type Statement = 'one_read' | 'other';

export type Access = 'data' | 'schema' | 'off';

export type Connection = 'visible' | 'hidden';

export type Rows = 'run' | 'ask_first' | 'refuse_access' | 'refuse_statement';

const is = (value: string, option: string): boolean => value === option;

export interface AccessInput {
  environment: Environment;
  setting: Setting;
}

export function access(input: AccessInput): Access {
  // chosen_data: The user chose schema and data for this connection.
  if (is(input.setting, 'data')) return 'data';
  // chosen_schema: The user chose schema only for this connection.
  if (is(input.setting, 'schema')) return 'schema';
  // chosen_off: The user closed this connection for Claude.
  if (is(input.setting, 'off')) return 'off';
  // production_default: Production rows stay closed until the user opens them.
  if (is(input.setting, 'not_set') && is(input.environment, 'prod')) return 'schema';
  // other_default: Outside production Claude can read rows without any setup.
  return 'data';
}

export interface ConnectionInput {
  environment: Environment;
  setting: Setting;
}

export function connection(input: ConnectionInput): Connection {
  const accessValue = access(input);
  // closed: Claude does not learn that a closed connection exists.
  if (is(accessValue, 'off')) return 'hidden';
  // open: Tables and columns can be read with schema only as well.
  return 'visible';
}

export interface RowsInput {
  caller: Caller;
  environment: Environment;
  setting: Setting;
  statement: Statement;
}

export function rows(input: RowsInput): Rows {
  const accessValue = access(input);
  // rows_closed: Reading rows needs access to data.
  if (!is(accessValue, 'data')) return 'refuse_access';
  // not_a_read: Claude and `udb` can only read. A write is refused before the user is asked.
  if (is(accessValue, 'data') && is(input.statement, 'other')) return 'refuse_statement';
  // chat_on_production: On production the user approves every query of the Claude panel.
  if (is(accessValue, 'data') && is(input.statement, 'one_read') && is(input.caller, 'chat') && is(input.environment, 'prod')) return 'ask_first';
  // udb_on_production: An agent in a terminal checks data on its own. The user allowed it by opening the rows.
  if (is(accessValue, 'data') && is(input.statement, 'one_read') && is(input.caller, 'udb') && is(input.environment, 'prod')) return 'run';
  // outside_production: One read outside production needs no approval.
  return 'run';
}
