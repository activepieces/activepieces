import { afterEach, describe, expect, it, vi } from 'vitest';
import { setClickupCustomFieldValue } from '../src/lib/actions/custom-fields/set-custom-fields-value';
import { mockClickUp, propsOf, runAction } from './clickup-test-helpers';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1946: a date custom field can show its time', () => {
  it('sends value_options when the time is wanted', async () => {
    const timeSwitch = Object.entries(propsOf(setClickupCustomFieldValue)).find(
      ([, prop]) => prop.type === 'CHECKBOX' && /time/i.test(prop.displayName)
    )?.[0];
    expect(timeSwitch).toBeDefined();
    const calls = mockClickUp((call) =>
      call.method === 'GET' ? { fields: [{ id: 'f1', name: 'Launch', type: 'date', type_config: {} }] } : {}
    );
    await runAction(setClickupCustomFieldValue, {
      list_id: 'l1',
      task_id: 't1',
      field_id: 'f1',
      value: '1798731000000',
      [timeSwitch ?? '']: true,
    });
    expect(calls.find((call) => call.method === 'POST')?.body?.['value_options']).toEqual({ time: true });
  });
});
