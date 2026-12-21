import { AppConnectionType } from '@activepieces/pieces-framework';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => {
  const update: Record<string, unknown>[] = [];
  return { update };
});

vi.mock('@googleapis/calendar', () => ({
  calendar: () => ({
    events: {
      get: async () => ({ data: { id: 'evt1', summary: 'Sync', attendees: [{ email: 'old@example.com' }] } }),
      update: async (params: Record<string, unknown>) => {
        calls.update.push(params);
        return { data: { id: 'evt1' } };
      },
    },
  }),
}));

import { addAttendeesToEventAction } from '../src/lib/actions/add-attendees.action';

beforeEach(() => {
  calls.update.length = 0;
});

describe('PIE-1289 Add Attendees sends invitations', () => {
  it('emails all guests when Send Notifications is left out (saved flows)', async () => {
    await addAttendeesToEventAction.run(context({ calendar_id: 'primary', eventId: 'evt1', attendees: ['new@example.com'] }));
    expect(calls.update[0]).toMatchObject({ sendUpdates: 'all' });
    expect(calls.update[0]).toMatchObject({ requestBody: { attendees: [{ email: 'old@example.com' }, { email: 'new@example.com' }] } });
  });

  it('passes the chosen value', async () => {
    await addAttendeesToEventAction.run(context({ calendar_id: 'primary', eventId: 'evt1', attendees: [' new@example.com ', ''], send_notifications: 'none' }));
    expect(calls.update[0]).toMatchObject({ sendUpdates: 'none', requestBody: { attendees: [{ email: 'old@example.com' }, { email: 'new@example.com' }] } });
  });
});

function context(propsValue: Record<string, unknown>) {
  return Reflect.apply(fakeContext, undefined, [propsValue]);
}

function fakeContext(propsValue: Record<string, unknown>) {
  return { auth: { type: AppConnectionType.OAUTH2, access_token: 'token-123', data: {} }, propsValue, store: {}, files: {} };
}
