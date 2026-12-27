import { expect, it } from 'vitest';
import { addInsert, emptyChanges, toggleDelete } from './changes';
import { duplicateValues, parseClipboard, pasteCells, type PasteInto } from './copyRows';
import type { Cell, ColumnInfo } from './types';

const col = (name: string, dataType: string, extra: Partial<ColumnInfo> = {}): ColumnInfo => ({ name, dataType, nullable: true, defaultValue: null, primaryKey: false, autoIncrement: false, comment: null, ...extra });
const pk = (extra: Partial<ColumnInfo> = {}) => col('id', 'int', { primaryKey: true, nullable: false, ...extra });
const structure = [pk({ autoIncrement: true }), col('name', 'text'), col('qty', 'int'), col('photo', 'blob'), col('total', 'int', { generated: true }), col('ok', 'tinyint(1)')];

it('duplicates a row without its key, generated and binary values', () => {
  const row: Record<string, Cell> = { id: 7, name: 'Ann', qty: null, photo: '0xCAFE', total: 9, ok: 1 };
  expect(duplicateValues(structure, 'mysql', (c) => row[c])).toEqual({ values: { name: 'Ann', qty: null, ok: 1 }, left: ['photo'] });
  // SQLite: a blob can sit in any column
  expect(duplicateValues([col('v', '')], 'sqlite', () => '0xCAFE…')).toEqual({ values: {}, left: ['v'] });
  expect(duplicateValues([col('v', 'text')], 'mysql', () => '0xCAFE')).toEqual({ values: { v: '0xCAFE' }, left: [] });
});

it('copies BIT(1), but not the hex of a longer BIT', () => {
  const bits = [pk({ autoIncrement: true }), col('flag', 'bit(1)'), col('mask', 'bit(8)')];
  const row: Record<string, Cell> = { id: 1, flag: 1, mask: '0xA5' };
  expect(duplicateValues(bits, 'mysql', (c) => row[c])).toEqual({ values: { flag: 1 }, left: ['mask'] });
  const paste = pasteCells(emptyChanges(), [['1', '0xA5']], {
    engine: 'mysql', structure: bits, columns: ['flag', 'mask'], row: 0, loaded: 0, nextId: () => 'bits', keyOf: () => null, original: () => null,
  });
  expect(paste.changes.inserts.map((i) => i.values)).toEqual([{ flag: 1 }]);
  expect(paste.left).toEqual(['mask']);
});

it('reads tables, but keeps several lines of text in one cell', () => {
  expect(parseClipboard('', 'a\tb\r\nc\t\r\n')).toEqual([['a', 'b'], ['c', '']]);
  expect(parseClipboard('', '{\n\t"a": 1\n}')).toEqual([['{\n\t"a": 1\n}']]);
  expect(parseClipboard('<table><tr><td gdg-raw-value="1.50">1.5</td><td>x<br>y</td></tr></table>', 'z')).toEqual([['1.50', 'x\ny']]);
  expect(parseClipboard('<p>hi</p>', 'hi')).toEqual([['hi']]);
  expect(parseClipboard('', '')).toEqual([]);
});

const rows: Cell[][] = [[1, 'Ann', 5, '0xAA', 10, 1], [2, 'Bob', 6, null, 12, 0]];
const names = structure.map((c) => c.name);
let n = 0;
const into = (row: number, from = 0): PasteInto => ({
  engine: 'mysql', structure, columns: names.slice(from), row, loaded: 2, nextId: () => `new${++n}`,
  keyOf: (r) => ({ id: rows[r][0] }), original: (r, c) => rows[r][names.indexOf(c)],
});

it('pastes a copied row into a new one: no repeated id, nothing generated or binary', () => {
  const out = pasteCells(addInsert(emptyChanges(), 'x'), [['1', 'Ann', '', '0xAA', '10', 'TRUE']], into(2));
  expect(out.changes.inserts).toEqual([{ id: 'x', values: { name: 'Ann', ok: '1' } }]);
  expect(out).toMatchObject({ left: ['photo', 'total'], cut: false });
});

it('writes over loaded rows and adds the ones that do not fit', () => {
  const out = pasteCells(emptyChanges(), [['Bo', ''], ['Cy', '8']], into(1, 1));
  expect(Object.values(out.changes.updates)).toEqual([{ key: { id: 2 }, values: { name: 'Bo', qty: null } }]);
  expect(out.changes.inserts.map((i) => i.values)).toEqual([{ name: 'Cy', qty: '8' }]);
});

it('keeps a new id from a spreadsheet, drops a repeated one, a header line and extra columns', () => {
  const out = pasteCells(emptyChanges(), [['id', 'name'], ['50', 'a'], ['50', 'b'], ['2', 'c']], into(2));
  expect(out.changes.inserts.map((i) => i.values)).toEqual([{ id: '50', name: 'a' }, { name: 'b' }, { name: 'c' }]);
  expect(pasteCells(emptyChanges(), [['1', 'x', 'y']], into(0, 5)).cut).toBe(true);
});

it('a key of several columns is left out only when all of it repeats', () => {
  const s2 = [col('a', 'int', { primaryKey: true }), col('b', 'int', { primaryKey: true }), col('n', 'int')];
  const p: PasteInto = { ...into(1), structure: s2, columns: ['a', 'b', 'n'], loaded: 1, original: (_, c) => ({ a: 1, b: 1, n: 5 })[c] as Cell };
  expect(pasteCells(emptyChanges(), [['1', '1', '5'], ['1', '2', '5']], p).changes.inserts.map((i) => i.values)).toEqual([{ n: '5' }, { a: '1', b: '2', n: '5' }]);
  expect(duplicateValues(s2, 'mysql', () => 1).values).toEqual({ n: 1 });
});

it('pasting a row over another one keeps that one\'s key', () => {
  const out = pasteCells(emptyChanges(), [['1', 'Ann']], into(1));
  expect(Object.values(out.changes.updates)).toEqual([{ key: { id: 2 }, values: { name: 'Ann' } }]);
});

it('leaves a row marked for deletion alone', () => {
  const c = toggleDelete(emptyChanges(), { id: 1 });
  expect(pasteCells(c, [['zz']], into(0, 1)).changes).toEqual(c);
});
