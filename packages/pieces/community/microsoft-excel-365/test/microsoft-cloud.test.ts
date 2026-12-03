import { describe, expect, it } from 'vitest';
import { getGraphBaseUrl, microsoftCloudProperty } from '../src/lib/common/microsoft-cloud';

describe('cloud options', () => {
  it('keeps the existing stored values and adds a distinct DoD value', () => {
    expect(microsoftCloudProperty.options.options.map((option) => [option.label, option.value])).toEqual([
      ['Commercial (Global)', 'login.microsoftonline.com'],
      ['US Government (GCC High)', 'login.microsoftonline.us'],
      ['US Government (DoD)', 'login.microsoftonline.us:443'],
    ]);
  });

  it('maps each cloud to its Graph root', () => {
    expect(getGraphBaseUrl('login.microsoftonline.com')).toBe('https://graph.microsoft.com');
    expect(getGraphBaseUrl('login.microsoftonline.us')).toBe('https://graph.microsoft.us');
    expect(getGraphBaseUrl('login.microsoftonline.us:443')).toBe('https://dod-graph.microsoft.us');
    expect(getGraphBaseUrl(undefined)).toBe('https://graph.microsoft.com');
  });
});
