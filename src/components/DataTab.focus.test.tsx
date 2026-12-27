import { act, forwardRef, useImperativeHandle } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../lib/api';
import type { Cell, QueryResult, TableStructure } from '../lib/types';
import { useApp, type TableTab } from '../store/app';
import { ConnectionScope } from '../store/workspace';
import type { DataGridHandle, DataGridProps } from './DataGrid';
import DataTab from './DataTab';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let grid: DataGridProps;
let moved: ((row: number) => number | null) | null;
const clearSelection = vi.fn();
vi.mock('./DataGrid', () => ({
  default: forwardRef<DataGridHandle, DataGridProps>((props, ref) => {
    grid = props;
    useImperativeHandle(ref, () => ({ focus: () => {}, selectRow: () => {}, clearSelection, pasteTarget: () => null, moveSelection: (f) => void (moved = f) }));
    return null;
  }),
}));
vi.mock('./FilterBar', () => ({ default: () => null }));

const column = (name: string, dataType: string, primaryKey = false) => ({ name, dataType, nullable: !primaryKey, defaultValue: null, primaryKey, autoIncrement: false, comment: null });
const structure: TableStructure = { name: 't', kind: 'table', columns: [column('id', 'int', true), column('notes', 'text')], indexes: [], foreignKeys: [], ddl: null };
const tab: TableTab = { id: 'tab', kind: 'table', table: 't', objectKind: 'table', view: 'data', database: 'db' };
let rows: Cell[][];
let root: Root;
let truncated = false;
const page = () => ({ columns: [{ name: 'id', typeName: 'INT' }, { name: 'notes', typeName: 'TEXT' }], rows, truncated }) as unknown as QueryResult;
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const shown = () => Array.from({ length: grid.rowCount }, (_, r) => [grid.getValue(r, 0), grid.getValue(r, 1)]);
const render = (active: boolean) => act(async () => root.render(<ConnectionScope id="c"><DataTab tab={tab} active={active} /></ConnectionScope>));
const focus = () => act(async () => void window.dispatchEvent(new Event('focus')));
const old = [[1, 'one'], [2, 'two']];
const fresh = [[0, 'zero'], [2, 'two']];

const start = async (environment: string) => {
  const session = { connectionId: 'c', config: { id: 'c', name: 'c', engine: 'mysql', environment } };
  useApp.setState({ focusRefresh: {}, rowPanelOpen: true, workspaces: { c: { session, tabs: [tab], activeTabId: 'tab', dirtyTabs: {} } } } as never);
  await render(true);
  rows = fresh;
};

beforeEach(() => {
  rows = old;
  moved = null;
  truncated = false;
  vi.spyOn(api, 'tableStructure').mockResolvedValue(structure);
  vi.spyOn(api, 'countRows').mockResolvedValue(2);
  vi.spyOn(api, 'selectPage').mockImplementation(async () => page());
  document.body.innerHTML = '<div id="portal"></div><div id="host"></div>';
  root = createRoot(document.getElementById('host')!);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

it('the window gets the focus: new rows, same selection by key, no recount', async () => {
  await start('dev');
  clearSelection.mockClear();
  await focus();
  expect(shown()).toEqual(fresh);
  expect([moved!(0), moved!(1)]).toEqual([null, 1]);
  expect(clearSelection).not.toHaveBeenCalled();
  expect(api.countRows).toHaveBeenCalledTimes(1);
});

it('coming back to the tab refreshes it; a hidden tab ignores the window focus', async () => {
  await start('dev');
  await render(false);
  await focus();
  expect(shown()).toEqual(old);
  await render(true);
  expect(shown()).toEqual(fresh);
});

it('a focus while a refresh still runs does not start another', async () => {
  await start('dev');
  let finish!: (r: QueryResult) => void;
  vi.mocked(api.selectPage).mockImplementationOnce(() => new Promise((r) => (finish = r)));
  await focus();
  await focus();
  expect(api.selectPage).toHaveBeenCalledTimes(2);
  await act(async () => finish(page()));
  expect(shown()).toEqual(fresh);
});

it('unsaved changes and an open cell editor stop it', async () => {
  await start('dev');
  const overlay = document.createElement('div');
  document.getElementById('portal')!.append(overlay);
  await focus();
  overlay.remove();
  act(() => grid.onEdit!(0, 1, 'edited'));
  await focus();
  expect(api.selectPage).toHaveBeenCalledTimes(1);
  expect(shown()[0]).toEqual([1, 'edited']);
});

it('an edit made while the rows load keeps the old rows', async () => {
  await start('dev');
  let finish!: (r: QueryResult) => void;
  vi.mocked(api.selectPage).mockImplementationOnce(() => new Promise((r) => (finish = r)));
  await focus();
  act(() => grid.onEdit!(0, 1, 'edited'));
  await act(async () => finish(page()));
  expect(shown()).toEqual([[1, 'edited'], [2, 'two']]);
});

it('a failure keeps the rows and says so until the next good load', async () => {
  await start('dev');
  vi.mocked(api.selectPage).mockRejectedValueOnce(new Error('gone away'));
  await focus();
  expect(shown()).toEqual(old);
  expect(q('stale-note')!.title).toContain('gone away');
  await focus();
  expect(q('stale-note')).toBeNull();
  expect(shown()).toEqual(fresh);
});

it('the total follows the rows without a recount', async () => {
  await start('dev');
  rows = [[2, 'two']];
  await focus();
  expect(q('row-range')!.textContent).toBe('1–1 of 1');
  // more rows than the known total, and more pages after them: the total is unknown until a recount
  rows = fresh;
  truncated = true;
  await focus();
  expect(q('row-range')!.textContent).toBe('1–2+');
  expect(api.countRows).toHaveBeenCalledTimes(1);
});

it('is off on prod until the user turns it on', async () => {
  await start('prod');
  await focus();
  expect(shown()).toEqual(old);
  act(() => useApp.getState().setFocusRefresh('c', true));
  await focus();
  expect(shown()).toEqual(fresh);
});
