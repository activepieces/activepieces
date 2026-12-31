import { createHash } from 'crypto';
import { HttpError, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { emailOctopusApi } from '../src/lib/common/api';
import { emailOctopusUtils } from '../src/lib/common/utils';

const auth = { type: AppConnectionType.SECRET_TEXT, secret_text: 'test-key' } as const;

afterEach(() => vi.restoreAllMocks());

describe('add or update contact', () => {
  test('leaves out empty field values, an untouched multiple choice included', async () => {
    const send = mockResponse();
    await emailOctopusApi.upsertContact({
      auth,
      listId: 'list-1',
      emailAddress: 'jane@example.com',
      fields: {
        FirstName: 'Jane',
        LastName: '',
        Birthday: null,
        City: undefined,
        Interests: [],
        Colors: ['red'],
        Pets: 0,
      },
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        method: HttpMethod.PUT,
        body: {
          email_address: 'jane@example.com',
          fields: { FirstName: 'Jane', Colors: ['red'], Pets: 0 },
        },
      }),
    );
  });
});

describe('finding a contact', () => {
  test.each(['jane@example.com', 'jane@example.com ', ' Jane@Example.com\n'])(
    'hashes %j without surrounding spaces or capitals',
    async (contact) => {
      const send = mockResponse();
      await emailOctopusApi.getContact({ auth, listId: 'list-1', contact });
      const hash = createHash('md5').update('jane@example.com').digest('hex');
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          url: `https://api.emailoctopus.com/lists/list-1/contacts/${hash}`,
        }),
      );
    },
  );

  test('uses a contact ID as it is', async () => {
    const send = mockResponse();
    await emailOctopusApi.getContact({ auth, listId: 'list-1', contact: 'contact-1' });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://api.emailoctopus.com/lists/list-1/contacts/contact-1',
      }),
    );
  });
});

describe('load error message', () => {
  test.each([
    [401, { detail: 'Invalid key.' }, 'Could not load lists. Check your connection.'],
    [403, undefined, 'Could not load lists. Check your connection.'],
    [
      429,
      { detail: 'Slow down.' },
      'Could not load lists: too many requests. Wait a few seconds and try again.',
    ],
    [500, { detail: 'Internal error.' }, 'Could not load lists: Internal error.'],
    [502, '<html></html>', 'Could not load lists.'],
  ])('status %s', (status, responseBody, expected) => {
    const error = new HttpError(undefined, { status, responseBody });
    expect(emailOctopusUtils.loadErrorMessage({ error, items: 'lists' })).toBe(expected);
  });

  test('an error without a response', () => {
    expect(emailOctopusUtils.loadErrorMessage({ error: new Error('x'), items: 'campaigns' })).toBe(
      'Could not load campaigns.',
    );
  });
});

describe('webhook events', () => {
  const bounced = { type: 'contact.bounced', campaign_id: 'c1' };
  const otherCampaign = { type: 'contact.bounced', campaign_id: 'c2' };
  const opened = { type: 'contact.opened', campaign_id: 'c1' };
  const filter = { type: 'contact.bounced', filterKey: 'campaign_id' } as const;

  test('reads every matching event of a list body', () => {
    const body = [bounced, otherCampaign, opened, null];
    expect(
      emailOctopusUtils.filterWebhookEvents({ ...filter, body, filterValue: undefined }),
    ).toEqual([bounced, otherCampaign]);
    expect(emailOctopusUtils.filterWebhookEvents({ ...filter, body, filterValue: 'c1' })).toEqual([
      bounced,
    ]);
  });

  test('reads a single event body', () => {
    expect(
      emailOctopusUtils.filterWebhookEvents({ ...filter, body: bounced, filterValue: undefined }),
    ).toEqual([bounced]);
  });
});

function mockResponse() {
  return vi
    .spyOn(httpClient, 'sendRequest')
    .mockResolvedValue({ status: 200, headers: {}, body: {} });
}
