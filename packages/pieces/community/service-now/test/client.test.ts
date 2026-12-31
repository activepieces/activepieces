import { httpClient } from '@activepieces/pieces-common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceNowClient } from '../src/lib/common/client';

const client = new ServiceNowClient({
  instanceUrl: 'https://dev12345.service-now.com',
  auth: { type: 'basic', username: 'admin', password: 'secret' },
});

const sendRequest = vi.spyOn(httpClient, 'sendRequest');

function respondWith(body: unknown) {
  sendRequest.mockResolvedValue({ status: 200, headers: {}, body });
}

function lastRequest() {
  return sendRequest.mock.calls[sendRequest.mock.calls.length - 1][0];
}

describe('ServiceNowClient', () => {
  beforeEach(() => {
    respondWith({ result: [] });
  });

  afterEach(() => {
    sendRequest.mockReset();
  });

  it('sends email recipients as arrays with an html body and no body key', async () => {
    await client.sendEmail({
      to: ['a@example.com'],
      cc: ['b@example.com'],
      bcc: ['c@example.com'],
      subject: 'Hello',
      body: '<p>Hi</p>',
    });

    expect(lastRequest().body).toEqual({
      to: ['a@example.com'],
      cc: ['b@example.com'],
      bcc: ['c@example.com'],
      subject: 'Hello',
      html: '<p>Hi</p>',
    });
    expect(lastRequest().body).not.toHaveProperty('body');
  });

  it('pages knowledge articles with limit and offset', async () => {
    await client.searchKnowledgeArticles({ limit: 5, offset: 10 });

    expect(lastRequest().queryParams).toEqual({ limit: '5', offset: '10' });
  });

  it('sends update_view only when the view should be counted', async () => {
    await client.getKnowledgeArticle({ article_sys_id: 'KB0010001', update_view: true });
    expect(lastRequest().queryParams).toEqual({ update_view: 'true' });

    await client.getKnowledgeArticle({ article_sys_id: 'KB0010001', update_view: false });
    expect(lastRequest().queryParams).toBeUndefined();

    await client.getKnowledgeArticle({ article_sys_id: 'KB0010001' });
    expect(lastRequest().queryParams).toBeUndefined();
  });

  it('omits sysparm_fields when the field list is empty', async () => {
    await client.getRecord('incident', 'abc', { sysparm_fields: [] });
    await client.createRecord('incident', {}, { sysparm_fields: [] });
    await client.updateRecord('incident', 'abc', {}, { sysparm_fields: [] });
    await client.findRecord('incident', 'active=true', { fields: [] });

    expect(sendRequest).toHaveBeenCalledTimes(4);
    sendRequest.mock.calls.forEach(([request]) => {
      expect(request.queryParams ?? {}).not.toHaveProperty('sysparm_fields');
    });
  });

  it('lists common tables first, then custom tables, and hides system tables', async () => {
    respondWith({
      result: [
        { name: 'alm_asset', label: 'Asset' },
        { name: 'incident', label: 'Incident' },
        { name: 'sys_audit', label: 'Audit' },
        { name: 'ts_word', label: 'Word' },
        { name: 'v_view', label: 'View' },
        { name: 'pa_job', label: 'Job' },
        { name: 'u_custom', label: 'Custom' },
        { name: 'x_app_thing', label: 'Thing' },
      ],
    });

    const values = (await client.getTables()).map((table) => table.value);

    expect(values).toEqual([
      'incident',
      'change_request',
      'problem',
      'sc_request',
      'task',
      'sys_user',
      'sys_user_group',
      'cmdb_ci',
      'u_custom',
      'x_app_thing',
      'alm_asset',
    ]);
  });
});
