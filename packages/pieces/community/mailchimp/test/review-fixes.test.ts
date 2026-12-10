import { describe, expect, test } from 'vitest';
import '../src';
import { mailchimpApi } from '../src/lib/common/client';

describe('review fixes', () => {
  test('requireText accepts a numeric id from an agent tool or a mapped value', () => {
    expect(mailchimpApi.requireText({ value: 12345, label: 'Segment or Tag' })).toBe('12345');
  });

  test('requireText still rejects empty values', () => {
    expect(() => mailchimpApi.requireText({ value: '  ', label: 'Segment or Tag' })).toThrow('Segment or Tag is required.');
    expect(() => mailchimpApi.requireText({ value: Number.NaN, label: 'Segment or Tag' })).toThrow('Segment or Tag is required.');
  });

  test('a single mapped tag name with a comma stays one tag', () => {
    expect(mailchimpApi.toStringList('Smith, Jones')).toEqual(['Smith, Jones']);
    expect(mailchimpApi.toStringList(['a', 'b', 'a'])).toEqual(['a', 'b']);
  });

  test('invalid merge fields JSON fails instead of being dropped', () => {
    expect(() => mailchimpApi.parseJsonObject({ value: '{PHONE: 1', label: 'Merge Fields' })).toThrow();
  });
});
