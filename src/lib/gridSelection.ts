import { CompactSelection, type GridSelection } from '@glideapps/glide-data-grid';

type Range = NonNullable<GridSelection['current']>['range'];

/**
 * The selection after the rows moved. `newIndex` gives a row's new place, null when it is gone. A cell range
 * is kept when its rows are still next to each other; otherwise only the active cell stays selected.
 */
export function movedSelection(sel: GridSelection, newIndex: (row: number) => number | null): GridSelection {
  let rows = CompactSelection.empty();
  for (const r of sel.rows) {
    const to = newIndex(r);
    if (to !== null) rows = rows.add(to);
  }
  const cur = sel.current;
  const row = cur ? newIndex(cur.cell[1]) : null;
  if (!cur || row === null) return { columns: sel.columns, rows };
  const moved = (range: Range): Range | null => {
    const y = newIndex(range.y);
    if (y === null) return null;
    for (let i = 1; i < range.height; i++) if (newIndex(range.y + i) !== y + i) return null;
    return { ...range, y };
  };
  const cell: [number, number] = [cur.cell[0], row];
  const range = moved(cur.range);
  return {
    columns: sel.columns,
    rows,
    current: range
      ? { cell, range, rangeStack: cur.rangeStack.map(moved).filter((r) => r !== null) }
      : { cell, range: { x: cell[0], y: row, width: 1, height: 1 }, rangeStack: [] },
  };
}
