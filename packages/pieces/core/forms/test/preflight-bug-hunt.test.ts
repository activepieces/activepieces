import { describe, expect, it } from 'vitest';
import { firstRecord, runForm } from './helpers';

const toggle = (value: unknown) =>
  runForm({ inputs: [{ displayName: 'Agree', type: 'toggle', required: false }], body: { agree: value } });

describe('preflight bug hunt: form', () => {
  it.each([[1, true], [0, false]])('toggle number %j -> %j', async (value, expected) => {
    expect(firstRecord(await toggle(value))['agree']).toBe(expected);
  });
  it('toggle posted twice as hidden off plus ticked on is true', async () => {
    expect(firstRecord(await toggle(['off', 'on']))['agree']).toBe(true);
  });
  it('toggle posted twice as hidden off only is false', async () => {
    expect(firstRecord(await toggle(['off']))['agree']).toBe(false);
  });
  it('field named Constructor left out reads as missing', async () => {
    const out = firstRecord(
      await runForm({ inputs: [{ displayName: 'Constructor', type: 'toggle', required: false }], body: {} }),
    );
    expect(out['constructor']).toBe(false);
  });
  it('required field named Constructor left out is refused', async () => {
    const run = runForm({ inputs: [{ displayName: 'Constructor', type: 'text', required: true }], body: {} });
    await expect(run).rejects.toThrow('Field Constructor is required');
  });
  it('required file with only empty parts is refused', async () => {
    const run = runForm({ inputs: [{ displayName: 'Doc', type: 'file', required: true }], body: { doc: [''] } });
    await expect(run).rejects.toThrow('Field Doc is required');
  });
});
