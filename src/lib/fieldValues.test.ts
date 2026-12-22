import { describe, expect, it } from 'vitest';
import { canOpenInEditor, editorMode, isBinaryType, isTextLike, needsValidJson, nowKeyword, prettyJson, specialCell, specialOf, specialValues, valueOptions, type FieldInfo } from './fieldValues';

const field = (type: string, extra: Partial<FieldInfo> = {}): FieldInfo => ({ type, nullable: true, primaryKey: false, autoIncrement: false, defaultValue: null, ...extra });
const kinds = (opts: { kind: string }[]) => opts.map((o) => o.kind);

describe('field value menu', () => {
  it('picks the right NOW() keyword', () => {
    expect(nowKeyword('datetime')).toBe('CURRENT_TIMESTAMP');
    expect(nowKeyword('timestamp(6)')).toBe('CURRENT_TIMESTAMP');
    expect(nowKeyword('DATE')).toBe('CURRENT_DATE');
    expect(nowKeyword('time')).toBe('CURRENT_TIME');
    expect(nowKeyword('varchar(20)')).toBeNull();
  });

  it('knows text-like columns', () => {
    expect(isTextLike('varchar(255)')).toBe(true);
    expect(isTextLike('json')).toBe(true);
    expect(isTextLike('')).toBe(true); // SQLite column without a type
    expect(isTextLike('int(11) unsigned')).toBe(false);
    expect(isTextLike('decimal(10,2)')).toBe(false);
    expect(isTextLike('datetime')).toBe(false);
  });

  it('pretty-prints JSON objects and arrays only', () => {
    expect(prettyJson('{"a":1,"b":[1,2]}')).toBe('{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}');
    expect(prettyJson('[1]')).toBe('[\n  1\n]');
    expect(prettyJson('12')).toBeNull();
    expect(prettyJson('{broken')).toBeNull();
  });

  it('offers what fits the column, like TablePlus', () => {
    expect(kinds(valueOptions(field('text'), 'mysql', false, 'x'))).toEqual(['null', 'default', 'empty', 'file']);
    expect(kinds(valueOptions(field('timestamp', { nullable: false, defaultValue: 'CURRENT_TIMESTAMP' }), 'mysql', false, 'x'))).toEqual(['default', 'now']);
    expect(kinds(valueOptions(field('int', { nullable: false, primaryKey: true, autoIncrement: true }), 'mysql', false, 1))).toEqual(['default']);
    expect(kinds(valueOptions(field('int', { nullable: false }), 'mysql', false, 1))).toEqual([]);
    expect(kinds(valueOptions(field('json'), 'mysql', false, '{"a":1}'))).toContain('pretty');
    expect(kinds(valueOptions(field('json'), 'mysql', false, '{\n  "a": 1\n}'))).not.toContain('pretty');
  });

  it('SQLite offers DEFAULT only for new rows', () => {
    expect(kinds(valueOptions(field('TEXT', { defaultValue: "'x'" }), 'sqlite', false, 'y'))).not.toContain('default');
    expect(kinds(valueOptions(field('TEXT', { defaultValue: "'x'" }), 'sqlite', true, 'y'))).toContain('default');
    // Postgres can SET col = DEFAULT in an UPDATE, like MySQL
    expect(kinds(valueOptions(field('text', { defaultValue: "'x'::text" }), 'postgres', false, 'y'))).toContain('default');
  });
});

describe('NULL / DEFAULT in a value menu', () => {
  const e = "enum('no','yes')";
  it('follows the ⋯ menu rules', () => {
    expect(specialValues(field(e), 'mysql', false)).toEqual(['null', 'default']);
    // NOT NULL with a default: DEFAULT only
    expect(specialValues(field(e, { nullable: false, defaultValue: 'no' }), 'mysql', false)).toEqual(['default']);
    // NOT NULL without a default: neither
    expect(specialValues(field(e, { nullable: false }), 'mysql', false)).toEqual([]);
    // SQLite: DEFAULT only for a new row
    expect(specialValues(field(e), 'sqlite', false)).toEqual(['null']);
    expect(specialValues(field(e), 'sqlite', true)).toEqual(['null', 'default']);
  });

  it('knows which one a cell holds and what each one sets', () => {
    expect(specialOf(null)).toBe('null');
    expect(specialOf({ $expr: 'DEFAULT' })).toBe('default');
    expect(specialOf({ $expr: 'CURRENT_TIMESTAMP' })).toBeNull();
    expect(specialOf('no')).toBeNull();
    expect(specialCell('null')).toBeNull();
    expect(specialCell('default')).toEqual({ $expr: 'DEFAULT' });
  });
});

describe('value editor', () => {
  it('isBinaryType: by engine', () => {
    for (const t of ['blob', 'LONGBLOB', 'varbinary(16)', 'binary(16)', 'bit(1)', 'geometry', 'point', 'multipolygon']) expect(isBinaryType(t, 'mysql')).toBe(true);
    for (const t of ['text', 'varchar(255)', 'json', 'bigint', "enum('a')"]) expect(isBinaryType(t, 'mysql')).toBe(false);
    for (const t of ['bytea', 'BYTEA']) expect(isBinaryType(t, 'postgres')).toBe(true);
    for (const t of ['text', 'jsonb', 'point', 'bytea[]']) expect(isBinaryType(t, 'postgres')).toBe(false);
    expect(isBinaryType('BLOB', 'sqlite')).toBe(true);
    expect(isBinaryType('', 'sqlite')).toBe(false);
  });

  it('canOpenInEditor: text and JSON; not ENUM, SET, binary or numbers', () => {
    for (const t of ['text', 'LONGTEXT', 'varchar(255)', 'json']) expect(canOpenInEditor(t, 'mysql')).toBe(true);
    for (const t of ["enum('a','b')", "set('a','b')", 'blob', 'int', 'datetime']) expect(canOpenInEditor(t, 'mysql')).toBe(false);
    for (const t of ['text', 'jsonb', 'text[]', 'point']) expect(canOpenInEditor(t, 'postgres')).toBe(true);
    expect(canOpenInEditor('bytea', 'postgres')).toBe(false);
    expect(canOpenInEditor('', 'sqlite')).toBe(true);
  });

  it('editorMode: JSON columns, and text holding a JSON object or array', () => {
    expect(editorMode('json', '', 'mysql')).toBe('json');
    for (const v of ['', '42', '"x"']) expect(editorMode('jsonb', v, 'postgres')).toBe('json');
    expect(editorMode('json[]', '{1,2}', 'postgres')).toBe('text'); // an array literal
    expect(editorMode('longtext', ' {"a": 1}', 'mysql')).toBe('json');
    expect(editorMode('text', '[1, 2]', 'mysql')).toBe('json');
    expect(editorMode('text', '42', 'mysql')).toBe('text');
    expect(editorMode('varchar(255)', '{not json', 'mysql')).toBe('text');
  });

  it('needsValidJson: JSON columns, except in SQLite', () => {
    expect(needsValidJson('json', 'mysql')).toBe(true);
    expect(needsValidJson('jsonb', 'postgres')).toBe(true);
    expect(needsValidJson('json[]', 'postgres')).toBe(false);
    expect(needsValidJson('text', 'postgres')).toBe(false);
    expect(needsValidJson('JSON', 'sqlite')).toBe(false);
  });

  it('prettyJson changes whitespace only: big numbers, 1.0, repeated keys and escapes stay', () => {
    expect(prettyJson('{"id":9007199254740993,"a":1.0,"a":1e2,"u":"\\u00e9 \\"{,:"}')).toBe('{\n  "id": 9007199254740993,\n  "a": 1.0,\n  "a": 1e2,\n  "u": "\\u00e9 \\"{,:"\n}');
  });

  it('prettyJson lays out like JSON.stringify', () => {
    const value = { a: [], b: {}, c: [1, [2, { d: null }], 'x\\'], 'e "f"': { g: true, h: -1.5 }, i: '' };
    const pretty = JSON.stringify(value, null, 2);
    for (const text of [JSON.stringify(value), pretty, JSON.stringify(value, null, '\t'), ' [ ] ', '{ }']) expect(prettyJson(text)).toBe(JSON.stringify(JSON.parse(text), null, 2));
    expect(prettyJson(pretty)).toBe(pretty);
  });
});
