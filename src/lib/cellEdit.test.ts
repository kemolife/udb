import { expect, it } from 'vitest';
import { textCellEdit } from './cellEdit';

const choices = ['', 'new', 'paid'];

it("an ENUM's '' picked from the list replaces NULL and DEFAULT", () => {
  expect(textCellEdit({ data: '', enumPicked: 'value', enumChoices: choices }, null)).toEqual({ value: '' });
  expect(textCellEdit({ data: '', enumPicked: 'value', enumChoices: choices }, { $expr: 'DEFAULT' })).toEqual({ value: '' });
  expect(textCellEdit({ data: 'new', enumPicked: 'value', enumChoices: choices }, 'new')).toBeNull();
});

it('a paste into an ENUM cell keeps only its values', () => {
  expect(textCellEdit({ data: 'shipped', enumChoices: choices }, 'new')).toEqual({ rejected: '"shipped" is not one of the column\'s values' });
  expect(textCellEdit({ data: 'paid', enumChoices: choices }, 'new')).toEqual({ value: 'paid' });
});

it('NULL and DEFAULT from the list; leaving a typed edit empty keeps NULL or DEFAULT', () => {
  expect(textCellEdit({ data: '', enumPicked: 'null' }, 'new')).toEqual({ value: null });
  expect(textCellEdit({ data: '', enumPicked: 'null' }, null)).toBeNull();
  expect(textCellEdit({ data: '', enumPicked: 'default' }, 'new')).toEqual({ value: { $expr: 'DEFAULT' } });
  expect(textCellEdit({ data: '' }, null)).toBeNull();
  expect(textCellEdit({ data: 'x' }, null)).toEqual({ value: 'x' });
});
