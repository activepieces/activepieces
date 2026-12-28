import { describe, expect, test } from 'vitest';
import { runForm } from './helpers';

describe('PIE-1119 Web Form refuses missing Required fields', () => {
  test.each(['text', 'text_area', 'file'])('required %s missing or empty is refused', async (type) => {
    const inputs = [{ displayName: 'Field A', type, required: true }];
    await expect(runForm({ inputs, body: {} })).rejects.toThrow('Field Field A is required');
    await expect(runForm({ inputs, body: { fieldA: '' } })).rejects.toThrow('Field Field A is required');
    await expect(runForm({ inputs, body: { fieldA: [] } })).rejects.toThrow('Field Field A is required');
    await expect(runForm({ inputs, body: { fieldA: null } })).rejects.toThrow('Field Field A is required');
  });

  test.each(['text', 'text_area', 'file'])('optional %s missing is passed through', async (type) => {
    const inputs = [{ displayName: 'Field A', type, required: false }];
    expect(await runForm({ inputs, body: {} })).toEqual([{ fieldA: undefined }]);
  });

  test('required text present is kept', async () => {
    const inputs = [{ displayName: 'Field A', type: 'text', required: true }];
    expect(await runForm({ inputs, body: { fieldA: 'x' } })).toEqual([{ fieldA: 'x' }]);
  });

  test('required text whitespace-only is kept', async () => {
    const inputs = [{ displayName: 'Field A', type: 'text', required: true }];
    expect(await runForm({ inputs, body: { fieldA: ' ' } })).toEqual([{ fieldA: ' ' }]);
  });

  test('toggle given [] is still refused', async () => {
    const inputs = [{ displayName: 'Field A', type: 'toggle', required: false }];
    await expect(runForm({ inputs, body: { fieldA: [] } })).rejects.toThrow('must be a boolean');
  });
});
