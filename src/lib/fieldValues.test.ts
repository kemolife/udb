import { describe, expect, it } from 'vitest';
import { checkJson, editorMode, fieldInfos, isBinaryType, specialValues, isTextLike, nowKeyword, prettyJson, valueOptions, type FieldInfo } from './fieldValues';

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
  });
});

describe('value editor', () => {
  it('isBinaryType: blobs, binary, bit and spatial types; not text', () => {
    for (const t of ['blob', 'LONGBLOB', 'varbinary(16)', 'binary(16)', 'bit(1)', 'geometry', 'point', 'multipolygon']) expect(isBinaryType(t)).toBe(true);
    for (const t of ['text', 'varchar(255)', 'json', 'bigint', 'enum(\'a\')']) expect(isBinaryType(t)).toBe(false);
  });

  it('editorMode: JSON columns, and text holding a JSON object or array', () => {
    expect(editorMode('json', '')).toBe('json');
    expect(editorMode('longtext', ' {"a": 1}')).toBe('json');
    expect(editorMode('text', '[1, 2]')).toBe('json');
    expect(editorMode('text', '42')).toBe('text');
    expect(editorMode('varchar(255)', '{not json')).toBe('text');
  });
});

describe('fieldInfos and specialValues', () => {
  it('fieldInfos: from the structure by column name, loose defaults for a column it lacks', () => {
    const structure = { name: 't', kind: 'table' as const, indexes: [], foreignKeys: [], ddl: null, columns: [{ name: 'id', dataType: 'int', nullable: false, defaultValue: null, primaryKey: true, autoIncrement: true, comment: null }] };
    expect(fieldInfos([{ name: 'id', typeName: 'LONG' }, { name: 'total', typeName: 'DECIMAL' }], structure)).toEqual([
      { type: 'int', nullable: false, primaryKey: true, autoIncrement: true, defaultValue: null },
      { type: 'DECIMAL', nullable: true, primaryKey: false, autoIncrement: false, defaultValue: null },
    ]);
  });

  it('specialValues: NULL and DEFAULT only, in menu order', () => {
    expect(specialValues(valueOptions(field("enum('a')", { defaultValue: 'a' }), 'mysql', false, 'a'))).toEqual(['null', 'default']);
    expect(specialValues(valueOptions(field("enum('a')", { nullable: false }), 'mysql', false, 'a'))).toEqual([]);
  });
});

it('checkJson: the error and the indented text from one parse', () => {
  expect(checkJson('{"a":1}')).toEqual({ error: null, pretty: '{\n  "a": 1\n}' });
  expect(checkJson('12')).toEqual({ error: null, pretty: null });
  expect(checkJson('  ')).toEqual({ error: null, pretty: null });
  expect(checkJson('{a:1}')).toEqual({ error: expect.any(String), pretty: null });
});
