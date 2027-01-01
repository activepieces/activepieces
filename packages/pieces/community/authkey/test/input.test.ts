import { describe, expect, it } from 'vitest';
import { authkeyInput } from '../src/lib/common/input';

describe('authkeyInput.digits', () => {
  it.each([
    ['+91', '91'],
    [' 98765 43210 ', '9876543210'],
    ['987-654-3210', '9876543210'],
    ['(987) 654.3210', '9876543210'],
    [9876543210, '9876543210'],
  ])('cleans %s to %s', (value, expected) => {
    expect(authkeyInput.digits({ value, label: 'Mobile Number', required: true })).toBe(expected);
  });

  it('rejects letters with a readable message', () => {
    expect(() => authkeyInput.digits({ value: '98abc', label: 'Mobile Number', required: true })).toThrow(
      'Mobile Number must contain digits only, for example 9876543210.'
    );
    expect(() => authkeyInput.digits({ value: '+9x', label: 'Country Code', required: true })).toThrow(
      'Country Code must contain digits only, for example 91.'
    );
  });

  it('requires a value only when asked', () => {
    expect(() => authkeyInput.digits({ value: '  ', label: 'Mobile Number', required: true })).toThrow('Mobile Number is required.');
    expect(authkeyInput.digits({ value: undefined, label: 'Mobile Number', required: false })).toBeUndefined();
  });
});

describe('authkeyInput.variables', () => {
  it('drops reserved names in any case and keeps the rest', () => {
    expect(
      authkeyInput.variables({
        value: { name: 'Rahul', AUTHKEY: 'stolen', Mobile: '1', country_code: '1', email: 'x@y.z', otp: 4821 },
      })
    ).toEqual({ name: 'Rahul', otp: '4821' });
  });

  it('trims names and values and skips fully blank rows', () => {
    expect(authkeyInput.variables({ value: { ' name ': ' Rahul ', '': '' } })).toEqual({ name: 'Rahul' });
  });

  it('rejects an empty variable value', () => {
    expect(() => authkeyInput.variables({ value: { name: '  ' } })).toThrow('Variable "name" is empty.');
  });

  it('rejects a value with no name', () => {
    expect(() => authkeyInput.variables({ value: { '': 'Rahul' } })).toThrow('has no name');
  });

  it('returns an empty object for missing or non-object input', () => {
    expect(authkeyInput.variables({ value: undefined })).toEqual({});
    expect(authkeyInput.variables({ value: ['a'] })).toEqual({});
  });
});

describe('authkeyInput.email', () => {
  it('accepts and trims a valid address', () => {
    expect(authkeyInput.email({ value: ' test@example.com ', required: true })).toBe('test@example.com');
  });

  it('rejects an invalid address', () => {
    expect(() => authkeyInput.email({ value: 'not-an-email', required: true })).toThrow('"not-an-email" is not a valid email address.');
  });

  it('requires a value only when asked', () => {
    expect(() => authkeyInput.email({ value: '', required: true })).toThrow('Recipient Email is required.');
    expect(authkeyInput.email({ value: '', required: false })).toBeUndefined();
  });
});
