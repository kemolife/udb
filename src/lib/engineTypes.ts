import type { Engine } from './types';

/** What the app must know about an engine's column types. A new engine gets its own entry here. */
interface EngineTypes {
  /** the app only gets a cut hex preview of these values, not their content: never edited as text */
  binary: RegExp;
  /** columns that hold JSON: opened as JSON whatever the value is */
  json: RegExp;
  /** the database refuses invalid JSON in a `json` column (SQLite takes any text) */
  checksJson: boolean;
}

export const ENGINE_TYPES: Record<Engine, EngineTypes> = {
  mysql: {
    binary: /^\s*((tiny|medium|long)?blob|(var)?binary|bit\b|geometry|point|linestring|polygon|multi(point|linestring|polygon)|geometrycollection)/i,
    json: /^\s*json\b/i,
    checksJson: true,
  },
  // whole names only: `json[]` is an array literal (`{…}`), not JSON. bit and point arrive as plain text.
  postgres: { binary: /^\s*bytea\s*$/i, json: /^\s*jsonb?\s*$/i, checksJson: true },
  // the declared type is only a hint: any column can hold a blob, so the backend also refuses to overwrite one
  sqlite: { binary: /blob|binary/i, json: /^\s*jsonb?\b/i, checksJson: false },
};
