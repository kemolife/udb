import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { api } from '../lib/api';
import { boolValue } from '../lib/columns';
import type { QueryResult, TableStructure } from '../lib/types';
import { useApp, type TableTab } from '../store/app';
import { ConnectionScope } from '../store/workspace';
import type { DataGridProps } from './DataGrid';
import DataTab from './DataTab';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// the grid draws on a canvas: the test uses its props instead
let grid: DataGridProps;
vi.mock('./DataGrid', async () => {
  const { forwardRef } = await import('react');
  return {
    default: forwardRef((props: DataGridProps, _ref) => {
      grid = props;
      return null;
    }),
  };
});
vi.mock('./FilterBar', () => ({ default: () => null }));

it('the checkbox of a MySQL BIT(1) column shows its value and changes it with a number', async () => {
  const column = (name: string, dataType: string, primaryKey = false) => ({ name, dataType, nullable: !primaryKey, defaultValue: null, primaryKey, autoIncrement: false, comment: null });
  const structure: TableStructure = { name: 't', kind: 'table', columns: [column('id', 'int', true), column('flag', 'bit(1)')], indexes: [], foreignKeys: [], ddl: null };
  vi.spyOn(api, 'tableStructure').mockResolvedValue(structure);
  vi.spyOn(api, 'countRows').mockResolvedValue(1);
  vi.spyOn(api, 'selectPage').mockResolvedValue({ columns: [{ name: 'id', typeName: 'int' }, { name: 'flag', typeName: 'bit' }], rows: [[1, 1]], truncated: false } as unknown as QueryResult);
  const tab: TableTab = { id: 'tab', kind: 'table', table: 't', objectKind: 'table', view: 'data', database: 'db' };
  useApp.setState({ rowPanelOpen: false, workspaces: { c: { session: { connectionId: 'c', config: { id: 'c', name: 'c', engine: 'mysql' } }, tabs: [tab], activeTabId: 'tab', dirtyTabs: {} } } } as never);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<ConnectionScope id="c"><DataTab tab={tab} active /></ConnectionScope>));

  expect(grid.meta![1].boolean).toBe(true);
  expect(boolValue(grid.getValue(0, 1))).toBe(true);
  // what the grid's checkbox sends
  act(() => grid.onEdit!(0, 1, '0'));
  expect(grid.getValue(0, 1)).toBe(0);
  expect(boolValue(grid.getValue(0, 1))).toBe(false);
  // back to the value it had: no change left
  act(() => grid.onEdit!(0, 1, '1'));
  expect(grid.isCellEdited!(0, 1)).toBe(false);
  act(() => root.unmount());
  host.remove();
});
