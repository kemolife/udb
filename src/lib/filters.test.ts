import { describe, expect, it } from 'vitest';
import { RAW_SQL, binaryLiteral, compileFilter, hexLiteral, newRule, ruleCondition, ruleForCell, ruleForValue, stringLiteral, suggestionText, type FilterRule } from './filters';

const rule = (column: string, op: FilterRule['op'], value = '', extra: Partial<FilterRule> = {}): FilterRule => ({ ...newRule(column, op, value), ...extra });
const types = { id: 'bigint unsigned', name: 'varchar(255)', price: 'decimal(10,2)' };

describe('filter rules', () => {
  it('quotes values safely for each engine', () => {
    expect(stringLiteral('mysql', "O'Brien \\ x")).toBe("'O''Brien \\\\ x'");
    expect(stringLiteral('sqlite', "O'Brien \\ x")).toBe("'O''Brien \\ x'");
    expect(ruleCondition(rule('name', '=', "O'Brien"), 'mysql', types)).toBe("`name` = 'O''Brien'");
    expect(ruleCondition(rule('weird"col', '=', 'x'), 'sqlite')).toBe(`"weird""col" = 'x'`);
  });

  it('keeps numbers unquoted only in numeric columns', () => {
    expect(ruleCondition(rule('id', '>=', '90'), 'mysql', types)).toBe('`id` >= 90');
    expect(ruleCondition(rule('price', '<', '9.5'), 'mysql', types)).toBe('`price` < 9.5');
    expect(ruleCondition(rule('name', '=', '90'), 'mysql', types)).toBe("`name` = '90'");
    expect(ruleCondition(rule('id', '=', '1 OR 1=1'), 'mysql', types)).toBe("`id` = '1 OR 1=1'");
  });

  it('matches % and _ literally in contains / starts with', () => {
    expect(ruleCondition(rule('name', 'contains', '50%_off!'), 'mysql', types)).toBe("`name` LIKE '%50!%!_off!!%' ESCAPE '!'");
    expect(ruleCondition(rule('name', 'starts with', 'ab'), 'sqlite', types)).toBe(`"name" LIKE 'ab%' ESCAPE '!'`);
  });

  it('handles lists, ranges, null and empty', () => {
    expect(ruleCondition(rule('id', 'IN', '1, 2,,3'), 'mysql', types)).toBe('`id` IN (1, 2, 3)');
    expect(ruleCondition(rule('id', 'IN', ' , '), 'mysql', types)).toBeNull();
    expect(ruleCondition(rule('id', 'BETWEEN', '1', { value2: '9' }), 'mysql', types)).toBe('`id` BETWEEN 1 AND 9');
    expect(ruleCondition(rule('id', 'BETWEEN', '1'), 'mysql', types)).toBeNull();
    expect(ruleCondition(rule('name', 'IS NULL'), 'mysql', types)).toBe('`name` IS NULL');
    expect(ruleCondition(rule('name', 'is empty'), 'mysql', types)).toBe("(`name` IS NULL OR `name` = '')");
  });

  it('joins enabled rules with AND and passes raw SQL through', () => {
    const rules = [rule('id', '=', '5'), rule('name', 'contains', 'x', { enabled: false }), rule(RAW_SQL, '=', '`price` > 3 OR `price` IS NULL')];
    expect(compileFilter(rules, 'mysql', types)).toBe("(`id` = 5) AND (`price` > 3 OR `price` IS NULL)");
    expect(compileFilter([rule('id', '=', '5')], 'mysql', types)).toBe('`id` = 5');
    expect(compileFilter([], 'mysql')).toBeNull();
  });

  it('builds a rule from a cell value', () => {
    expect(ruleCondition(ruleForValue('id', 5245), 'mysql', types)).toBe('`id` = 5245');
    expect(ruleCondition(ruleForValue('name', null), 'mysql', types)).toBe('`name` IS NULL');
    expect(ruleCondition(ruleForValue('name', null, true), 'mysql', types)).toBe('`name` IS NOT NULL');
    // a foreign key jump on a binary key: the bytes as a hex literal, never the preview text
    expect(ruleCondition(ruleForCell('id', { $preview: '0xCAFE', complete: true })!, 'mysql', types)).toBe("`id` = X'CAFE'");
    expect(ruleForCell('id', { $preview: '0xCAFE…', complete: false })).toBeNull();
    // a column rule, so its chip shows the column and it can be negated like the others
    const jump = ruleForCell('id', { $preview: '0xCAFE', complete: true })!;
    expect(jump).toMatchObject({ column: 'id', op: '=', value: '0xCAFE', binary: true });
    expect(ruleCondition({ ...jump, op: '<>' }, 'sqlite', types)).toBe(`"id" <> X'CAFE'`);
    expect(ruleCondition({ ...jump, value: "0xCA'--" }, 'mysql', types)).toBeNull();
    // text operators would compare the `0x…` text and quietly match nothing: they filter nothing instead
    for (const op of ['LIKE', 'IN', 'contains', '<', 'BETWEEN', 'is empty'] as const) expect(ruleCondition({ ...jump, op, value2: '0xFF' }, 'mysql', types)).toBeNull();
    expect(ruleCondition({ ...jump, op: 'IS NULL' }, 'mysql', types)).toBe('`id` IS NULL');
    expect(hexLiteral('0xCAFE')).toBe("X'CAFE'");
    // typed by hand on a binary column: `0x…` is its bytes; other values and operators stay text
    const binTypes = { raw: 'varbinary(16)', data: 'BLOB' };
    expect(ruleCondition(rule('raw', '=', ' 0xCAFE '), 'mysql', binTypes)).toBe("`raw` = X'CAFE'");
    expect(ruleCondition(rule('data', '<>', '0xcafe'), 'sqlite', binTypes)).toBe(`"data" <> X'cafe'`);
    expect(ruleCondition(rule('raw', '=', 'abc'), 'mysql', binTypes)).toBe("`raw` = 'abc'");
    expect(ruleCondition(rule('raw', 'contains', '0xCA'), 'mysql', binTypes)).toBe("`raw` LIKE '%0xCA%' ESCAPE '!'");
    expect(ruleCondition(rule('name', '=', '0xCAFE'), 'mysql', types)).toBe("`name` = '0xCAFE'");
    expect(hexLiteral('CAFE')).toBeNull();
    expect(binaryLiteral({ $preview: '0xcafe', complete: true })).toBe("X'cafe'");
    expect(binaryLiteral({ $preview: '0x', complete: true })).toBe("X''");
    // never anything but hex in the SQL, even with a wrong flag
    expect(binaryLiteral({ $preview: "0xCA'; DROP TABLE t; --", complete: true })).toBeNull();
    expect(binaryLiteral({ $preview: '0xCAF', complete: true })).toBeNull();
    expect(binaryLiteral({ $preview: '0xCAFE…', complete: true })).toBeNull();
    expect(ruleCondition(ruleForCell('id', 7)!, 'sqlite', types)).toBe('"id" = 7');
    // value suggestions: binary data as its hex, never "[object Object]"; a preview cut short can't match, so none
    expect([null, 'a', 7, true, { $preview: '0xCAFE', complete: true }, { $preview: '0xCA…', complete: false }].map(suggestionText)).toEqual([null, 'a', '7', 'true', '0xCAFE', null]);
  });
});
