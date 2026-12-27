import { MySQL, PostgreSQL, SQLite, type SQLDialect } from '@codemirror/lang-sql';
import type { Engine } from './types';

// not in ENGINES: that file stays free of editor code
const DIALECTS: Record<Engine, SQLDialect> = { mysql: MySQL, postgres: PostgreSQL, sqlite: SQLite };

/** CodeMirror SQL dialect of an engine (highlighting and keywords in the editor and the WHERE filter) */
export function codeMirrorDialect(e: Engine): SQLDialect {
  return DIALECTS[e];
}
