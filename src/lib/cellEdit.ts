import type { SpecialValue } from './fieldValues';
import { isSqlExpr, type Cell } from './types';

/** What the grid's text editor, an ENUM list or a paste hands back for a cell */
export interface TextCellEdit {
  data: string;
  /** what was picked from an ENUM list (NULL, DEFAULT or one of the values); unset when typed or pasted */
  enumPicked?: SpecialValue | 'value';
  /** the ENUM column's values */
  enumChoices?: string[];
}

/** The value to write for an edited text cell holding `old`; null to leave it as it is; `rejected` (a message) when the edit isn't allowed */
export function textCellEdit(edit: TextCellEdit, old: Cell): { value: Cell } | { rejected: string } | null {
  const { data, enumPicked, enumChoices } = edit;
  if (enumPicked === 'null') return old === null ? null : { value: null };
  if (enumPicked === 'default') return isSqlExpr(old) && old.$expr.toUpperCase() === 'DEFAULT' ? null : { value: { $expr: 'DEFAULT' } };
  // a value picked from the list, '' included (it may be one of the ENUM's values)
  if (enumPicked === 'value') return old === data ? null : { value: data };
  // pasted into an ENUM cell: only one of its values (the database would refuse anything else, or store '')
  if (enumChoices && !enumChoices.includes(data)) return { rejected: `"${data}" is not one of the column's values` };
  // opening the editor on NULL / DEFAULT and leaving it empty keeps the value
  if (data === '' && (old === null || isSqlExpr(old))) return null;
  return { value: data };
}
