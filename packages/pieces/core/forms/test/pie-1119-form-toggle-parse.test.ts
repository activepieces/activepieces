import { describe, expect, test } from 'vitest';
import { runForm } from './helpers';

const inputs = [
  { displayName: 'Full Name', type: 'text', required: true },
  { displayName: 'Subscribe', type: 'toggle', required: false },
];

describe('PIE-1119 (C0240) Web Form toggle parsing', () => {
  test('control: toggle sent as "true" starts a run', async () => {
    expect(await runForm({ inputs, body: { fullName: 'Ann Lee', subscribe: 'true' } })).toEqual([{ fullName: 'Ann Lee', subscribe: true }]);
  });

  test('omitted optional toggle gives subscribe=false', async () => {
    expect(await runForm({ inputs, body: { fullName: 'Ann Lee' } })).toEqual([{ fullName: 'Ann Lee', subscribe: false }]);
  });

  test('ticked HTML checkbox "on" gives subscribe=true', async () => {
    expect(await runForm({ inputs, body: { fullName: 'Ann Lee', subscribe: 'on' } })).toEqual([{ fullName: 'Ann Lee', subscribe: true }]);
  });

  test.each([
    ['1', true], ['YES', true], [' On ', true], [true, true],
    ['0', false], ['no', false], ['OFF', false], ['false', false], [false, false], [null, false], ['', false],
  ])('value %j parses to %s', async (value, expected) => {
    expect(await runForm({ inputs, body: { fullName: 'A', subscribe: value } })).toEqual([{ fullName: 'A', subscribe: expected }]);
  });

  test('unknown value is refused', async () => {
    await expect(runForm({ inputs, body: { fullName: 'A', subscribe: 'maybe' } })).rejects.toThrow('Field Subscribe must be a boolean');
  });

  test('missing required toggle gives false like the hosted form', async () => {
    const req = [{ displayName: 'Agree', type: 'toggle', required: true }];
    expect(await runForm({ inputs: req, body: {} })).toEqual([{ agree: false }]);
  });
});
