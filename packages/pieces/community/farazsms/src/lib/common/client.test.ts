import { describe, expect, it } from 'vitest';
import { farazsmsClient } from './client';

describe('farazsmsClient helpers', () => {
  it('builds the case-sensitive Api-Key header with JSON content headers', () => {
    expect(farazsmsClient.buildHeaders({ apiKey: 'abc' })).toEqual({
      'Api-Key': 'abc',
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });
  });

  it('normalizes recipient arrays from strings and phone objects', () => {
    expect(
      farazsmsClient.normalizeRecipients([
        '09121111111',
        { phone: ' 09122222222 ' },
      ]),
    ).toEqual(['09121111111', '09122222222']);
  });

  it('converts pattern attributes to string values', () => {
    expect(
      farazsmsClient.normalizeAttributes({ code: 99, name: 'Ada', skip: null }),
    ).toEqual({ code: '99', name: 'Ada' });
  });

  it('defaults number_format to english', () => {
    expect(farazsmsClient.resolveNumberFormat(undefined)).toBe('english');
    expect(farazsmsClient.resolveNumberFormat('persian')).toBe('persian');
  });
});
