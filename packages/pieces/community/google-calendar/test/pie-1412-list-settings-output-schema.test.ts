/// <reference types="vitest/globals" />

import { createMockActionContext, OutputSchemaField } from '@activepieces/pieces-framework';
import { httpClient } from '@activepieces/pieces-common';
import { aiListSettings } from '../src/lib/actions/ai-list-settings';

function flattenDeclaredPaths({ fields, prefix = '' }: { fields: OutputSchemaField[]; prefix?: string }): string[] {
  return fields.flatMap((field) => {
    const segment = field.value ?? field.key;
    const path = segment === '' ? prefix : (prefix ? `${prefix}.${segment}` : segment);
    if (field.children && field.children.length > 0) {
      return flattenDeclaredPaths({ fields: field.children, prefix: path });
    }
    if (field.listItems && field.listItems.length > 0) {
      return flattenDeclaredPaths({ fields: field.listItems, prefix: `${path}[]` });
    }
    if (path === '') {
      return [];
    }
    return [path];
  });
}

const SETTINGS_LIST_BODY = {
  kind: 'calendar#settings',
  etag: '"p32ofplf5q6gf20g"',
  nextSyncToken: 'CPDAlvWDx70CEPDAlvWDx70CGAU=',
  items: [
    { kind: 'calendar#setting', etag: '"1"', id: 'timezone', value: 'America/Los_Angeles' },
    { kind: 'calendar#setting', etag: '"2"', id: 'weekStart', value: '1' },
    { kind: 'calendar#setting', etag: '"3"', id: 'format24HourTime', value: 'true' },
  ],
};

type ListSettingsContext = Parameters<typeof aiListSettings.run>[0];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('List Settings output schema', () => {
  test('declares the settings map the step returns, so an agent building a flow is offered settings.timezone', async () => {
    const sendRequest = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValue({ status: 200, headers: {}, body: SETTINGS_LIST_BODY });

    const context = {
      ...createMockActionContext({ propsValue: {} }),
      auth: { type: 'OAUTH2', access_token: 'token-123', data: {} },
    } as unknown as ListSettingsContext;

    const output = await aiListSettings.run(context);

    expect(sendRequest.mock.calls[0][0].url).toBe('https://www.googleapis.com/calendar/v3/users/me/settings');
    expect(output).toMatchObject({ settings: { timezone: 'America/Los_Angeles' } });

    const declaredPaths = flattenDeclaredPaths({ fields: aiListSettings.outputSchema?.fields ?? [] });
    expect(
      declaredPaths,
      'the step returns settings.timezone, but the declared output fields never list it',
    ).toContain('settings.timezone');
  });
});
