import { CompactSelection, type GridSelection } from '@glideapps/glide-data-grid';
import { expect, it } from 'vitest';
import { movedSelection } from './gridSelection';

const cells = (y: number, height: number): GridSelection => ({
  columns: CompactSelection.empty(),
  rows: CompactSelection.empty(),
  current: { cell: [1, y], range: { x: 1, y, width: 2, height }, rangeStack: [] },
});

it('moves selected rows and drops the ones that are gone', () => {
  const sel: GridSelection = { columns: CompactSelection.empty(), rows: CompactSelection.fromSingleSelection([0, 3]) };
  expect(movedSelection(sel, (r) => (r === 1 ? null : r + 1)).rows.toArray()).toEqual([1, 3]);
});

it('moves a cell range that stays together', () => {
  expect(movedSelection(cells(1, 2), (r) => r + 1).current).toEqual({ cell: [1, 2], range: { x: 1, y: 2, width: 2, height: 2 }, rangeStack: [] });
});

it('keeps only the active cell when rows came in between, nothing when its row is gone', () => {
  expect(movedSelection(cells(1, 2), (r) => r * 2).current).toEqual({ cell: [1, 2], range: { x: 1, y: 2, width: 1, height: 1 }, rangeStack: [] });
  expect(movedSelection(cells(1, 2), () => null).current).toBeUndefined();
});
