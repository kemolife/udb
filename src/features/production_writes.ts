// Compiled by `fel feature build` from production_writes.feature.fel. Edit the feature, not this file.
// When a tab may change data, and when uDB asks first.

import type { Engine, Environment } from './app';
export type { Engine, Environment };

export type Tab = 'locked' | 'unlocked';

export type Script = 'reads_only' | 'changes_data';

export type Rows = 'some' | 'every';

export type Protection = 'none' | 'write_lock';

export type Writes = 'allowed' | 'refused';

export type Question = 'none' | 'production';

export type EveryRowQuestion = 'none' | 'asked';

const is = (value: string, option: string): boolean => value === option;

export interface ProtectionInput {
  engine: Engine;
  environment: Environment;
}

export function protection(input: ProtectionInput): Protection {
  // postgres_production: PostgreSQL itself can keep a production tab read-only.
  if (is(input.engine, 'postgres') && is(input.environment, 'prod')) return 'write_lock';
  // other_engines: Only PostgreSQL has the lock.
  if (!is(input.engine, 'postgres')) return 'none';
  // outside_production: Data outside production may change freely.
  return 'none';
}

export interface WritesInput {
  engine: Engine;
  environment: Environment;
  tab: Tab;
}

export function writes(input: WritesInput): Writes {
  const protectionValue = protection(input);
  // tab_locked: A production tab is read-only until the user unlocks it.
  if (is(protectionValue, 'write_lock') && is(input.tab, 'locked')) return 'refused';
  // tab_unlocked: The user unlocked writes in this tab. Other tabs stay read-only.
  if (is(protectionValue, 'write_lock') && is(input.tab, 'unlocked')) return 'allowed';
  // no_lock: There is no lock on this connection.
  return 'allowed';
}

export interface QuestionInput {
  engine: Engine;
  environment: Environment;
  tab: Tab;
  script: Script;
}

export function question(input: QuestionInput): Question {
  const writesValue = writes(input);
  // nothing_can_change: The server refuses the change, so there is nothing to confirm.
  if (is(writesValue, 'refused')) return 'none';
  // only_reads: Reading does not change production.
  if (is(input.script, 'reads_only')) return 'none';
  // not_production: Only production asks before a change.
  if (is(input.environment, 'local') || is(input.environment, 'dev') || is(input.environment, 'staging')) return 'none';
  // change_on_production: On production the user confirms every run that changes data or schema.
  return 'production';
}

export interface EveryRowQuestionInput {
  engine: Engine;
  environment: Environment;
  tab: Tab;
  rows: Rows;
}

export function everyRowQuestion(input: EveryRowQuestionInput): EveryRowQuestion {
  const writesValue = writes(input);
  // cannot_change_rows: The server refuses the change, so there is nothing to confirm.
  if (is(writesValue, 'refused')) return 'none';
  // some_rows: The SQL says which rows it changes.
  if (is(input.rows, 'some')) return 'none';
  // all_rows: A missing WHERE is often a mistake, on every connection.
  return 'asked';
}
