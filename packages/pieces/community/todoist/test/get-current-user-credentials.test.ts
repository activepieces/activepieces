import { afterEach, describe, expect, test, vi } from 'vitest';
import { createMockActionContext } from '@activepieces/pieces-framework';
import '../src';
import { todoistGetCurrentUserAction } from '../src/lib/actions/get-current-user.action';

function stubUser(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: '2671355',
          email: 'me@example.com',
          full_name: 'Example User',
          token: API_TOKEN,
          websocket_url: `wss://ws.todoist.com/ws?token=${WS_TOKEN}`,
          tz_info: { timezone: 'Europe/Lisbon', gmt_string: '+00:00' },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('get current user', () => {
  test('returns the profile without Todoist credentials', async () => {
    stubUser();
    const output = await todoistGetCurrentUserAction.run({
      ...createMockActionContext({ propsValue: {} }),
      auth: { access_token: 'tok' },
    });
    expect(output).toMatchObject({ id: '2671355', email: 'me@example.com', tz_info: { timezone: 'Europe/Lisbon' } });
    const serialized = JSON.stringify(output);
    expect(serialized).not.toContain(API_TOKEN);
    expect(serialized).not.toContain(WS_TOKEN);
  });
});

const API_TOKEN = '0123456789abcdef0123456789abcdef01234567';
const WS_TOKEN = 'wsTokenValue0123456789abcdefghijklmnopqrstu';
