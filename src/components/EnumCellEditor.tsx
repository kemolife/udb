import { GridCellKind, type ProvideEditorComponent, type TextCell } from '@glideapps/glide-data-grid';
import { useMemo } from 'react';
import EnumList, { currentIndex, enumItems } from './EnumList';
import type { SpecialValue } from '../lib/fieldValues';
import type { TextCellEdit } from '../lib/cellEdit';

/** A text cell of an ENUM column: carries the values to pick from */
export type EnumTextCell = TextCell & {
  enumChoices?: string[];
  /** NULL / DEFAULT this cell may be set to */
  enumSpecials?: SpecialValue[];
  /** the cell holds NULL or DEFAULT now (its `data` is then empty) */
  enumCurrent?: SpecialValue | null;
  enumPicked?: TextCellEdit['enumPicked'];
};

/** Grid editor for ENUM cells: the shared EnumList, drawn at the cell (the grid's own editor box stays empty). */
export const EnumCellEditor: ProvideEditorComponent<EnumTextCell> = ({ value, initialValue, onFinishedEditing, target }) => {
  const items = useMemo(() => enumItems(value.enumChoices ?? [], value.enumSpecials), [value]);
  const current = currentIndex(items, value.enumCurrent ? { special: value.enumCurrent } : { value: value.data });
  return (
    <EnumList
      items={items}
      current={current}
      anchor={target}
      typed={initialValue}
      testId="enum-cell-editor"
      onPick={(it, movement) => {
        const data = it.value ?? '';
        onFinishedEditing({ ...value, kind: GridCellKind.Text, data, displayData: data, enumPicked: it.special ?? 'value' }, movement);
      }}
    />
  );
};
