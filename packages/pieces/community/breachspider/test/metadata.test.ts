import { describe, expect, test } from 'vitest';
import { breachspider } from '../src/index';

describe('piece metadata', () => {
  const actions = Object.values(breachspider.actions());

  test('has the five actions', () => {
    expect(actions.map((a) => a.name).sort()).toEqual(
      [
        'check_changes',
        'check_device',
        'check_devices',
        'custom_api_call',
        'lookup_cve',
      ].sort()
    );
  });

  test('every action except Custom API Call is read-only and has an outputSchema and aiMetadata', () => {
    for (const action of actions.filter((a) => a.name !== 'custom_api_call')) {
      expect(action.classification, action.name).toBe('READ');
      expect(action.outputSchema, action.name).toBeDefined();
      expect(action.aiMetadata?.description, action.name).toBeTruthy();
    }
  });
});
