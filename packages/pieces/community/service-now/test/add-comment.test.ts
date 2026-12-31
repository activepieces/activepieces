import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addCommentAction } from '../src/lib/actions/add-comment';

const auth = {
  type: 'CUSTOM_AUTH',
  props: {
    instanceUrl: 'https://dev12345.service-now.com',
    username: 'admin',
    password: 'secret',
  },
};

const sendRequest = vi.spyOn(httpClient, 'sendRequest');

function currentFieldIs(field: unknown) {
  sendRequest.mockImplementation(async (request) => ({
    status: 200,
    headers: {},
    body: { result: request.method === HttpMethod.GET ? field : { sys_id: 'abc' } },
  }));
}

function addComment({ table, type = 'comments' }: { table: string; type?: string }): Promise<unknown> {
  return Reflect.apply(addCommentAction.run, addCommentAction, [
    { auth, propsValue: { table, manual_sys_id: 'abc', comment_type: type, comment: 'New text' } },
  ]);
}

function sentMethods() {
  return sendRequest.mock.calls.map(([request]) => request.method);
}

describe('Add Comment or Work Note', () => {
  afterEach(() => {
    sendRequest.mockReset();
  });

  it('refuses to replace text in a plain text comments field', async () => {
    currentFieldIs({ comments: { value: 'Old text', display_value: 'Old text' } });

    await expect(addComment({ table: 'cmdb_ci' })).rejects.toThrow('already has text');
    expect(sentMethods()).toEqual([HttpMethod.GET]);
  });

  it.each([
    { name: 'an empty plain text field', field: { comments: { value: '', display_value: '' } } },
    { name: 'a journal with an empty raw value', field: { comments: { value: '', display_value: '2026-12-30 10:00:00 - Alex (Comments)\nOld text\n\n' } } },
    { name: 'a journal whose raw value is its last entry', field: { comments: { value: 'Old text', display_value: '2026-12-30 10:00:00 - Alex (Comments)\nOld text\n\n' } } },
    { name: 'a field the API leaves out', field: {} },
  ])('writes to $name', async ({ field }) => {
    currentFieldIs(field);

    await addComment({ table: 'u_custom' });

    expect(sentMethods()).toEqual([HttpMethod.GET, HttpMethod.PATCH]);
    expect(sendRequest.mock.calls[1][0].body).toEqual({ comments: 'New text' });
  });

  it('writes to an incident without reading it first', async () => {
    currentFieldIs({});

    await addComment({ table: 'incident', type: 'work_notes' });

    expect(sentMethods()).toEqual([HttpMethod.PATCH]);
  });
});
