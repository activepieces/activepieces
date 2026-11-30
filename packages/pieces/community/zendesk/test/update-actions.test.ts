import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { ZendeskAuthValue } from '../src/lib/common/client';
import { updateTicketAction } from '../src/lib/actions/update-ticket';
import { updateUserAction } from '../src/lib/actions/update-user';
import { updateOrganizationAction } from '../src/lib/actions/update-organization';

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  return {
    ...actual,
    httpClient: { ...actual.httpClient, sendRequest: vi.fn() },
  };
});

type RecordedRequest = {
  url: string;
  method: string;
  body?: Record<string, Record<string, unknown>>;
};

const customAuth = {
  type: AppConnectionType.CUSTOM_AUTH,
  props: {
    email: 'agent@example.com',
    token: 'my-api-token',
    subdomain: 'activepieceshelp',
  },
} as unknown as ZendeskAuthValue;

const sendRequestMock = vi.mocked(httpClient.sendRequest);

function installResponses({ knownEmails }: { knownEmails: Record<string, number> }) {
  sendRequestMock.mockImplementation(async (request) => {
    const url = request.url;
    if (request.method === HttpMethod.PUT) {
      return { status: 200, headers: {}, body: { ok: true } };
    }
    if (url.includes('/users/search.json')) {
      const email = decodeURIComponent(url.split('query=email:')[1] ?? '');
      const id = knownEmails[email];
      return {
        status: 200,
        headers: {},
        body: { users: id === undefined ? [] : [{ id }] },
      };
    }
    if (url.endsWith('/ticket_fields.json')) {
      return {
        status: 200,
        headers: {},
        body: {
          ticket_fields: [
            { id: 11, key: 'x', type: 'multiselect' },
            { id: 12, key: 'y', type: 'checkbox' },
            { id: 13, key: 'z', type: 'integer' },
          ],
        },
      };
    }
    if (url.endsWith('/organization_fields.json')) {
      return {
        status: 200,
        headers: {},
        body: { organization_fields: [{ id: 21, key: 'org_flag', type: 'checkbox' }] },
      };
    }
    return { status: 200, headers: {}, body: {} };
  });
}

function putBody(): Record<string, unknown> {
  const calls = sendRequestMock.mock.calls
    .map(([request]) => request as unknown as RecordedRequest)
    .filter((request) => request.method === HttpMethod.PUT);
  expect(calls).toHaveLength(1);
  const body = calls[0].body ?? {};
  return Object.values(body)[0];
}

function runAction({
  action,
  propsValue,
}: {
  action: { run: (context: never) => Promise<unknown> };
  propsValue: Record<string, unknown>;
}) {
  const context = { propsValue, auth: customAuth } as unknown as never;
  return action.run(context);
}

describe('updateTicketAction', () => {
  beforeEach(() => {
    sendRequestMock.mockReset();
    installResponses({ knownEmails: {} });
  });

  it('does not send an empty tags list', async () => {
    await runAction({
      action: updateTicketAction,
      propsValue: { ticket_id: '1', subject: 'Hi', tags: [] },
    });
    const body = putBody();
    expect(body).not.toHaveProperty('tags');
    expect(body.subject).toBe('Hi');
  });

  it('sends a non-empty tags list', async () => {
    await runAction({
      action: updateTicketAction,
      propsValue: { ticket_id: '1', tags: ['a'] },
    });
    expect(putBody().tags).toEqual(['a']);
  });

  it('omits collaborator_ids when no collaborator email resolves', async () => {
    await runAction({
      action: updateTicketAction,
      propsValue: {
        ticket_id: '1',
        subject: 'Hi',
        collaborator_emails: ['nobody@example.com'],
      },
    });
    expect(putBody()).not.toHaveProperty('collaborator_ids');
  });

  it('omits follower_ids when no follower email resolves', async () => {
    await runAction({
      action: updateTicketAction,
      propsValue: {
        ticket_id: '1',
        subject: 'Hi',
        follower_emails: ['nobody@example.com'],
      },
    });
    expect(putBody()).not.toHaveProperty('follower_ids');
  });

  it('sends collaborator_ids for emails that resolve', async () => {
    installResponses({ knownEmails: { 'known@example.com': 77 } });
    await runAction({
      action: updateTicketAction,
      propsValue: {
        ticket_id: '1',
        collaborator_emails: ['known@example.com', 'nobody@example.com'],
      },
    });
    expect(putBody().collaborator_ids).toEqual([77]);
  });

  it('skips an empty array custom field value', async () => {
    await runAction({
      action: updateTicketAction,
      propsValue: {
        ticket_id: '1',
        subject: 'Hi',
        custom_fields: { field_x: [] },
      },
    });
    expect(putBody()).not.toHaveProperty('custom_fields');
  });

  it('sends false and 0 custom field values for existing fields', async () => {
    await runAction({
      action: updateTicketAction,
      propsValue: {
        ticket_id: '1',
        custom_fields: { field_y: false, field_z: 0 },
      },
    });
    expect(putBody().custom_fields).toEqual([
      { id: 12, value: false },
      { id: 13, value: 0 },
    ]);
  });
});

describe('updateUserAction', () => {
  beforeEach(() => {
    sendRequestMock.mockReset();
    installResponses({ knownEmails: {} });
  });

  it('does not send an empty tags list', async () => {
    await runAction({
      action: updateUserAction,
      propsValue: { user_id: '1', name: 'Ann', tags: [] },
    });
    expect(putBody()).not.toHaveProperty('tags');
  });

  it('sends a non-empty tags list', async () => {
    await runAction({
      action: updateUserAction,
      propsValue: { user_id: '1', tags: ['a'] },
    });
    expect(putBody().tags).toEqual(['a']);
  });

  it('skips an empty array user field and sends a false one', async () => {
    await runAction({
      action: updateUserAction,
      propsValue: {
        user_id: '1',
        user_fields: { field_x: [], field_y: false },
      },
    });
    expect(putBody().user_fields).toEqual({ y: false });
  });

  it('omits user_fields when every value is an empty array', async () => {
    await runAction({
      action: updateUserAction,
      propsValue: { user_id: '1', name: 'Ann', user_fields: { field_x: [] } },
    });
    expect(putBody()).not.toHaveProperty('user_fields');
  });
});

describe('updateOrganizationAction', () => {
  beforeEach(() => {
    sendRequestMock.mockReset();
    installResponses({ knownEmails: {} });
  });

  it('does not send empty domain_names and tags', async () => {
    await runAction({
      action: updateOrganizationAction,
      propsValue: { organization_id: '1', name: 'Acme', domain_names: [], tags: [] },
    });
    const body = putBody();
    expect(body).not.toHaveProperty('domain_names');
    expect(body).not.toHaveProperty('tags');
  });

  it('sends non-empty domain_names and tags', async () => {
    await runAction({
      action: updateOrganizationAction,
      propsValue: {
        organization_id: '1',
        domain_names: ['acme.com'],
        tags: ['vip'],
      },
    });
    const body = putBody();
    expect(body.domain_names).toEqual(['acme.com']);
    expect(body.tags).toEqual(['vip']);
  });

  it('sends shared_tickets false', async () => {
    await runAction({
      action: updateOrganizationAction,
      propsValue: { organization_id: '1', shared_tickets: false },
    });
    expect(putBody().shared_tickets).toBe(false);
  });
});
