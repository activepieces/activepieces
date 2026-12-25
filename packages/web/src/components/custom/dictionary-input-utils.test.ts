import { describe, expect, it } from 'vitest';

import {
  getDuplicateKeys,
  hasDuplicateKeys,
  recordsEqual,
  toRecord,
} from './dictionary-input-utils';

describe('dictionary-input-utils', () => {
  it('detects duplicate non-empty keys', () => {
    const items = [
      { id: '1', key: 'page', value: '1' },
      { id: '2', key: 'page', value: '50' },
      { id: '3', key: 'limit', value: '10' },
    ];
    expect(Array.from(getDuplicateKeys(items))).toEqual(['page']);
    expect(hasDuplicateKeys(items)).toBe(true);
  });

  it('ignores multiple empty keys while editing new rows', () => {
    const items = [
      { id: '1', key: '', value: '' },
      { id: '2', key: '', value: '' },
      { id: '3', key: 'X-Two', value: 'b' },
    ];
    expect(getDuplicateKeys(items).size).toBe(0);
    expect(hasDuplicateKeys(items)).toBe(false);
  });

  it('compares records accurately', () => {
    expect(recordsEqual({ a: '1', b: '2' }, { b: '2', a: '1' })).toBe(true);
    expect(recordsEqual({ a: '1' }, { a: '2' })).toBe(false);
    expect(recordsEqual({ a: '1' }, { a: '1', b: '2' })).toBe(false);
  });

  it('converts unique items to a record without dropping values', () => {
    const items = [
      { id: '1', key: 'page', value: '1' },
      { id: '2', key: 'size', value: '50' },
    ];
    expect(toRecord(items)).toEqual({ page: '1', size: '50' });
  });
});
