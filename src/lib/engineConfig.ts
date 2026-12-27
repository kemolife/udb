import type { Engine } from './types';

/**
 * Everything that differs between the database engines, in one place. A new engine gets its own entry here;
 * the rest of the app asks for a feature (`ENGINES[engine].schemas`), never for an engine by name.
 * What the user may do (prod writes, which values a cell takes) is decided by the rules in features/*.fel, not here.
 */
export interface EngineConfig {
  label: 'MySQL' | 'SQLite' | 'PostgreSQL';
  /** a server with host, port, user and databases, and its defaults; null: a local file */
  server: { port: number; user: string } | null;
  /** databases have schemas: tabs, the sidebar and saved data are kept per schema */
  schemas: boolean;
  /** what the connection form says about a prod connection */
  prodHint: string;
  /** a script runs in one transaction: a failing statement rolls back the ones before it */
  scriptInTransaction: boolean;
  /** Backup and Restore in the ⋯ menu; null: not supported yet */
  backup: {
    /** of the selected database (a server); else of the whole file */
    perDatabase: boolean;
    extension: string;
    open: { label: string; extensions: string[] };
    restoreWarning: (target: string) => string;
  } | null;
  sql: {
    /** language name for sql-formatter */
    formatter: 'mysql' | 'postgresql' | 'sqlite';
    /** quote character around names */
    identQuote: '`' | '"';
    /** names that need no quotes */
    plainIdent: RegExp;
    /** backslash is an escape character in strings */
    backslashEscapes: boolean;
    booleans: { true: string; false: string };
    /** LIKE that ignores case, for "contains" & co. */
    like: 'LIKE' | 'ILIKE';
    /** no implicit casts: LIKE needs a text column, and boolean = 1 is an error */
    strictTypes: boolean;
  };
  types: {
    /** the app only gets a cut hex preview of these values, not their content: never edited as text */
    binary: RegExp;
    /** columns that hold JSON: opened as JSON whatever the value is */
    json: RegExp;
    /** the database refuses invalid JSON in a `json` column (SQLite takes any text) */
    checksJson: boolean;
    /** columns whose digits must be sent as a number, not as text; null: none */
    sendAsNumber: RegExp | null;
    /** types that hold any text; the others have a text form of their own (uuid, inet…). null: every type the app does not know holds text */
    text: RegExp | null;
    /** array types; null: the engine has none */
    array: RegExp | null;
    /** any column can hold a binary value whatever its type, shown like this; null: only the `binary` types do */
    blobText: RegExp | null;
  };
}

const ASKS_ON_PROD = 'Statements that change data ask for confirmation before they run.';

export const ENGINES: Record<Engine, EngineConfig> = {
  mysql: {
    label: 'MySQL',
    server: { port: 3306, user: 'root' },
    schemas: false,
    prodHint: ASKS_ON_PROD,
    scriptInTransaction: false,
    backup: {
      perDatabase: true,
      extension: 'sql',
      open: { label: 'SQL file', extensions: ['sql'] },
      restoreWarning: (target) => `This runs every statement of the file in "${target}". Tables in the file are dropped and created again.`,
    },
    sql: {
      formatter: 'mysql',
      identQuote: '`',
      plainIdent: /^[A-Za-z_][A-Za-z0-9_]*$/,
      backslashEscapes: true,
      booleans: { true: '1', false: '0' },
      like: 'LIKE',
      strictTypes: false,
    },
    types: {
      binary: /^\s*((tiny|medium|long)?blob|(var)?binary|bit\b|geometry|point|linestring|polygon|multi(point|linestring|polygon)|geometrycollection)/i,
      json: /^\s*json\b/i,
      checksJson: true,
      // text sent to a BIT column is read as bytes: '1' is 0x31, too long for BIT(1)
      sendAsNumber: /^\s*bit\b/i,
      text: null,
      array: null,
      blobText: null,
    },
  },
  postgres: {
    label: 'PostgreSQL',
    server: { port: 5432, user: 'postgres' },
    schemas: true,
    prodHint: 'Read-only in uDB. A tab can unlock writes after a confirmation; Claude and udb always stay read-only.',
    scriptInTransaction: true,
    backup: null,
    sql: {
      formatter: 'postgresql',
      identQuote: '"',
      // unquoted names are folded to lower case, so `ClientId` must be quoted
      plainIdent: /^[a-z_][a-z0-9_]*$/,
      backslashEscapes: false,
      booleans: { true: 'TRUE', false: 'FALSE' },
      // ignores case like MySQL's default collation does
      like: 'ILIKE',
      strictTypes: true,
    },
    types: {
      // whole names only: `json[]` is an array literal (`{…}`), not JSON. bit and point arrive as plain text.
      binary: /^\s*bytea\s*$/i,
      json: /^\s*jsonb?\s*$/i,
      checksJson: true,
      sendAsNumber: null,
      text: /^\s*(text|citext|name|bpchar|"char"|varchar|char|character( varying)?)\s*(\(\d+\))?\s*$/i,
      array: /\[\]\s*$/,
      blobText: null,
    },
  },
  sqlite: {
    label: 'SQLite',
    server: null,
    schemas: false,
    prodHint: ASKS_ON_PROD,
    scriptInTransaction: false,
    backup: {
      perDatabase: false,
      extension: 'sqlite',
      open: { label: 'SQLite database', extensions: ['sqlite', 'sqlite3', 'db', 'db3', 's3db'] },
      restoreWarning: (target) => `This replaces everything in "${target}" with the backup.`,
    },
    sql: {
      formatter: 'sqlite',
      identQuote: '"',
      plainIdent: /^[A-Za-z_][A-Za-z0-9_]*$/,
      backslashEscapes: false,
      booleans: { true: '1', false: '0' },
      like: 'LIKE',
      strictTypes: false,
    },
    types: {
      // the declared type is only a hint: any column can hold a blob, so the backend also refuses to overwrite one
      binary: /blob|binary/i,
      json: /^\s*jsonb?\b/i,
      checksJson: false,
      sendAsNumber: null,
      text: null,
      array: null,
      blobText: /^0x[0-9A-F]*…?$/,
    },
  },
};

/** Every engine, in the order the connection form shows them */
export const ENGINE_NAMES = Object.keys(ENGINES) as Engine[];
