import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { updateSubscriberDetailsAction } from '../src/lib/actions/update-subscriber-details';
import { updateSubscriberJsonAction } from '../src/lib/actions/update-subscriber-json';

describe.each([
  { title: 'Update Subscriber', action: updateSubscriberDetailsAction },
  {
    title: 'Update Subscriber (JSON fields)',
    action: updateSubscriberJsonAction,
  },
])('$title', ({ action }) => {
  let updateBodies: unknown[];

  beforeEach(() => {
    updateBodies = [];
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(
      async ({ method, body }) => {
        if (method === HttpMethod.PUT) {
          updateBodies.push(body);
        }
        return { status: 200, headers: {}, body: [] };
      }
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('omits a blank name and phone so the saved values are kept', async () => {
    await action.run(createContext({ name: '', phone: '' }));

    expect(JSON.parse(JSON.stringify(updateBodies[0]))).not.toHaveProperty(
      'Name'
    );
    expect(JSON.parse(JSON.stringify(updateBodies[0]))).not.toHaveProperty(
      'MobileNumber'
    );
  });

  it('sends a filled name and phone', async () => {
    await action.run(createContext({ name: 'Jane', phone: '+14155550123' }));

    expect(updateBodies[0]).toMatchObject({
      Name: 'Jane',
      MobileNumber: '+14155550123',
    });
  });
});

function createContext({ name, phone }: { name: string; phone: string }) {
  return {
    auth: { secret_text: 'key', type: 'SECRET_TEXT' },
    propsValue: { listId: 'list-1', email: 'jane@example.com', name, phone },
  };
}
