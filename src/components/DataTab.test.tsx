import { EditorView } from '@codemirror/view';
import { act, forwardRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../lib/api';
import type { Cell, QueryResult, TableStructure } from '../lib/types';
import { useApp, type TableTab } from '../store/app';
import { ConnectionScope } from '../store/workspace';
import type { DataGridProps } from './DataGrid';
import DataTab from './DataTab';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no layout; CodeMirror measures text ranges
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

// the grid draws on a canvas: the tests use its props instead
let grid: DataGridProps;
vi.mock('./DataGrid', () => ({
  default: forwardRef((props: DataGridProps, _ref) => {
    grid = props;
    return null;
  }),
}));
vi.mock('./FilterBar', () => ({ default: () => null }));

const column = (name: string, dataType: string, primaryKey = false) => ({ name, dataType, nullable: !primaryKey, defaultValue: null, primaryKey, autoIncrement: false, comment: null });
const structure: TableStructure = { name: 't', kind: 'table', columns: [column('id', 'int', true), column('notes', 'text')], indexes: [], foreignKeys: [], ddl: null };
let rows: Cell[][];
let root: Root;
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const click = (id: string) => act(async () => q(id)!.click());
const type = (text: string) => {
  const view = EditorView.findFromDOM(document.querySelector<HTMLElement>('.cm-editor')!)!;
  act(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }));
};
const notes = () => Array.from({ length: grid.rowCount }, (_, r) => [grid.getValue(r, 0), grid.getValue(r, 1)]);

beforeEach(async () => {
  rows = [[1, 'one'], [2, 'two']];
  vi.spyOn(api, 'tableStructure').mockResolvedValue(structure);
  vi.spyOn(api, 'countRows').mockResolvedValue(2);
  vi.spyOn(api, 'selectPage').mockImplementation(async () => ({ columns: [{ name: 'id', typeName: 'INT' }, { name: 'notes', typeName: 'TEXT' }], rows, truncated: false }) as unknown as QueryResult);
  const tab: TableTab = { id: 'tab', kind: 'table', table: 't', objectKind: 'table', view: 'data', database: 'db' };
  const session = { connectionId: 'c', config: { id: 'c', name: 'c', engine: 'mysql' } };
  useApp.setState({ rowPanelOpen: true, workspaces: { c: { session, tabs: [tab], activeTabId: 'tab', dirtyTabs: {} } } } as never);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<ConnectionScope id="c"><DataTab tab={tab} active /></ConnectionScope>));
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

const openFromPanel = async () => {
  act(() => grid.onSelectRows!([1]));
  await click('field-expand');
};
const openFromGrid = async () => {
  act(() => grid.onCellMenu!(1, 1, 0, 0));
  const item = [...q('cell-menu')!.querySelectorAll('button')].find((b) => b.textContent!.includes('Open in editor'))!;
  await act(async () => item.click());
};

it.each([['row panel', openFromPanel], ['grid', openFromGrid]])('opened from the %s: a refresh keeps the text, and Apply edits the same row', async (_, open) => {
  await open();
  type('two, edited');
  rows = [[0, 'zero'], [1, 'one'], [2, 'two']];
  await click('refresh');
  expect(notes()).toEqual(rows);
  await click('value-apply');
  expect(q('value-editor')).toBeNull();
  expect(notes()).toEqual([[0, 'zero'], [1, 'one'], [2, 'two, edited']]);
});

it('a row that is gone after a refresh: the text stays to copy, nothing can be applied', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await openFromGrid();
  type('two, edited');
  rows = [[1, 'one'], [3, 'three']];
  await click('refresh');
  expect(q('value-apply')).toBeNull();
  expect(q('value-editor')!.textContent).toContain('This row is no longer loaded');
  expect(q('value-editor-text')!.textContent).toContain('two, edited');
  const close = [...q('value-editor')!.querySelectorAll('button')].find((b) => b.textContent === 'Close')!;
  await act(async () => close.click());
  expect(confirm).toHaveBeenCalled();
  expect(q('value-editor')).not.toBeNull();
  expect(notes()).toEqual(rows);
});

it('edits a new row', async () => {
  await click('add-row');
  act(() => grid.onSelectRows!([2]));
  await click('field-expand');
  type('new');
  await click('value-apply');
  expect(notes()[2]).toEqual([null, 'new']);
});

it.each([
  ['a view', 'mysql', 'view', true, 'View · read-only'],
  ['a table without a primary key', 'mysql', 'table', false, 'Read-only · no primary key'],
  ['a locked production table', 'postgres', 'table', true, 'Read-only · prod'],
  ['a locked production table without a primary key', 'postgres', 'table', false, 'Read-only · no primary key'],
] as const)('%s is read-only and says why', async (_, engine, objectKind, hasKey, text) => {
  vi.mocked(api.tableStructure).mockResolvedValue({ ...structure, columns: [column('id', 'int', hasKey), column('notes', 'text')] });
  const tab: TableTab = { id: 'other', kind: 'table', table: 't', objectKind, view: 'data', database: 'db' };
  const session = { connectionId: 'c', config: { id: 'c', name: 'c', engine, environment: 'prod' }, schemas: [] };
  act(() => useApp.setState({ workspaces: { c: { session, tabs: [tab], activeTabId: 'other', dirtyTabs: {} } } } as never));
  await act(async () => root.render(<ConnectionScope id="c"><DataTab key="other" tab={tab} active /></ConnectionScope>));
  const notes = ['View · read-only', 'Read-only · no primary key', 'Read-only · prod'].filter((n) => document.body.textContent!.includes(n));
  expect(notes).toEqual([text]);
  expect(grid.editable).toBe(false);
  expect((q('add-row') as HTMLButtonElement).disabled).toBe(true);
});
