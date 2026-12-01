import { describe, expect, it } from 'vitest';
import { excelCommon, valueFieldKeys, valuesToRow } from '../src/lib/common/common';

describe('uniqueHeaderKeys', () => {
  it('gives a repeated header a name no other column uses', () => {
    expect(excelCommon.uniqueHeaderKeys({ headers: ['B', 'B'], startColumn: 0 })).toEqual(['B', 'B_2']);
    expect(excelCommon.uniqueHeaderKeys({ headers: ['X', 'X', 'B'], startColumn: 0 })).toEqual(['X', 'B_2', 'B']);
  });
});

describe('row value keys', () => {
  it('keeps blank headers apart from a header named like their column', () => {
    expect(valueFieldKeys({ headers: ['B', ''], startColumn: 0 })).toEqual(['h:B', 'h:B_2']);
  });

  it('escapes dots so the builder does not nest the field', () => {
    expect(valueFieldKeys({ headers: ['No.', 'E.mail'], startColumn: 0 })).toEqual(['h:No%2E', 'h:E%2Email']);
  });

  it('writes form keys under their header after a column is inserted', () => {
    const headers = ['Name', 'Company', 'Email'];
    expect(valuesToRow({ values: { 'h:Name': 'Ann', 'h:Email': 'a@x.com' }, headers, startColumn: 0 })).toEqual([
      'Ann',
      null,
      'a@x.com',
    ]);
  });

  it('keeps number keys from saved steps positional, even with numeric headers', () => {
    expect(valuesToRow({ values: { '0': 'first', '1': 'second' }, headers: ['1', 'Name'], startColumn: 0 })).toEqual([
      'first',
      'second',
    ]);
  });

  it('accepts plain header names from agents', () => {
    expect(valuesToRow({ values: { 'E.mail': 'a@x.com' }, headers: ['No.', 'E.mail'], startColumn: 0 })).toEqual([
      null,
      'a@x.com',
    ]);
  });

  it('fails clearly on an unknown column or empty values', () => {
    expect(() => valuesToRow({ values: { Emial: 'x' }, headers: ['Email'], startColumn: 0 })).toThrow(
      'Column "Emial" not found. Headers: Email',
    );
    expect(() => valuesToRow({ values: {}, headers: ['Email'], startColumn: 0 })).toThrow('Values is empty');
  });
});
