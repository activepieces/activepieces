import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  createAudienceAction,
  deleteAudienceAction,
  listSubscribersAction,
  updateAudienceAction,
} from '../src/lib/actions/audiences';
import {
  exitAutomationAction,
  listAutomationsAction,
  triggerAutomationAction,
} from '../src/lib/actions/automations';
import {
  cancelCampaignAction,
  createCampaignAction,
  getCampaignAction,
  listCampaignsAction,
  sendCampaignAction,
} from '../src/lib/actions/campaigns';
import {
  createOrderAction,
  upsertCartAction,
  upsertProductAction,
} from '../src/lib/actions/commerce';
import {
  addContactTagsAction,
  deleteContactAction,
  listContactsAction,
  removeContactTagsAction,
  updateContactScoreAction,
} from '../src/lib/actions/contacts';
import { createDomainAction, deleteDomainAction } from '../src/lib/actions/domains';
import { listEventsAction, trackEventsBatchAction } from '../src/lib/actions/events';
import {
  getFormAction,
  listFormsAction,
  listSegmentContactsAction,
  listSegmentsAction,
} from '../src/lib/actions/forms-and-segments';
import { getEmailBodyAction } from '../src/lib/actions/get-email-body';
import { listSuppressionsAction } from '../src/lib/actions/suppressions';
import {
  createTemplateAction,
  deleteTemplateAction,
  getTemplateAction,
  publishTemplateAction,
  updateTemplateAction,
} from '../src/lib/actions/templates';
import {
  createVerificationListAction,
  getVerificationListAction,
  getVerificationListResultsAction,
} from '../src/lib/actions/verifications';
import { replies, run, stubFetch } from './helpers';

afterEach(() => vi.unstubAllGlobals());

describe('email body, contacts, tags & scoring actions', () => {
  test('get_email_body fetches /emails/:id/body', async () => {
    const seen = stubFetch(replies([{ body: { text: 'Hello', html: '<p>Hello</p>' } }]));
    expect(await run({ action: getEmailBodyAction, props: { email_id: 'em_123' } })).toEqual({
      text: 'Hello',
      html: '<p>Hello</p>',
    });
    expect(seen[0].url.pathname).toBe('/v2/emails/em_123/body');
  });

  test('list_contacts, delete_contact, add/remove_contact_tags, update_contact_score', async () => {
    const seen = stubFetch(replies([
      { body: { data: [{ id: 'con_1', email: 'ada@example.com' }], total_records: 1 } },
      { status: 404, body: { error: 'Not found' } },
      { body: { data: { id: 'con_1', email: 'ada@example.com', tags: ['vip'], changed: ['vip'] } } },
      { body: { data: { id: 'con_1', email: 'ada@example.com', tags: [], changed: ['vip'] } } },
      { body: { data: { id: 'con_1', email: 'ada@example.com', score: 30, previous_score: 10 } } },
    ]));

    expect(
      await run({
        action: listContactsAction,
        props: { search: 'ada', audience_id: 'aud_1', tag: 'vip', unsubscribed: 'no', limit: 10, page: 1 },
      }),
    ).toMatchObject({ count: 1, totalRecords: 1 });
    expect(Object.fromEntries(seen[0].url.searchParams)).toEqual({
      search: 'ada',
      audience_id: 'aud_1',
      'filter[tag]': 'vip',
      unsubscribed: 'false',
      limit: '10',
      page: '1',
    });

    expect(await run({ action: deleteContactAction, props: { contact: 'ada@example.com' } })).toEqual({
      id: 'ada@example.com',
      deleted: false,
      alreadyRemoved: true,
    });
    expect(seen[1]).toMatchObject({ method: 'DELETE' });
    expect(seen[1].url.pathname).toBe('/v2/contacts/ada%40example.com');

    expect(
      await run({ action: addContactTagsAction, props: { contact: 'con_1', tags: ['vip', ' vip '] } }),
    ).toEqual({ id: 'con_1', email: 'ada@example.com', tags: ['vip'], changed: ['vip'] });
    expect(seen[2]).toMatchObject({ method: 'POST', body: { tags: ['vip'] } });

    expect(
      await run({ action: removeContactTagsAction, props: { contact: 'con_1', tags: ['vip'] } }),
    ).toEqual({ id: 'con_1', email: 'ada@example.com', tags: [], changed: ['vip'] });
    expect(seen[3]).toMatchObject({ method: 'DELETE', body: { tags: ['vip'] } });

    expect(
      await run({ action: updateContactScoreAction, props: { contact: 'con_1', operation: 'add', value: 20 } }),
    ).toEqual({ id: 'con_1', email: 'ada@example.com', score: 30, previous_score: 10 });
    expect(seen[4].body).toEqual({ operation: 'add', value: 20 });

    await expect(
      run({ action: updateContactScoreAction, props: { contact: 'con_1', operation: 'add', value: 1.5 } }),
    ).rejects.toThrow('whole number');
  });
});

describe('audiences, subscribers & suppressions actions', () => {
  test('create_audience handles 201 and 409 existing, update/delete/list_subscribers/list_suppressions', async () => {
    const seen = stubFetch(replies([
      { status: 409, body: { error: 'Exists', existing: { id: 'aud_1', name: 'News' } } },
      { body: { id: 'aud_1', name: 'Newsletter', visibility: 'public' } },
      { body: { data: [{ id: 'sub_1', email: 'ada@example.com' }] } },
      { body: { deleted: true } },
      { body: { data: [{ id: 'sup_1', email: 'bad@example.com' }] } },
    ]));

    expect(await run({ action: createAudienceAction, props: { name: 'News', double_opt_in: true } })).toEqual({
      id: 'aud_1',
      name: 'News',
      alreadyExists: true,
    });
    expect(seen[0].body).toEqual({ name: 'News', double_opt_in: true });

    expect(
      await run({ action: updateAudienceAction, props: { audience: 'aud_1', name: 'Newsletter', visibility: 'public', double_opt_in: 'on' } }),
    ).toMatchObject({ id: 'aud_1', name: 'Newsletter' });
    expect(seen[1].body).toEqual({ name: 'Newsletter', visibility: 'public', double_opt_in: true });

    await expect(
      run({ action: updateAudienceAction, props: { audience: 'aud_1', visibility: 'keep', double_opt_in: 'keep' } }),
    ).rejects.toThrow('at least one field');

    expect(await run({ action: listSubscribersAction, props: { audience: 'aud_1', subscribed: 'yes' } })).toMatchObject({ count: 1 });
    expect(seen[2].url.pathname).toBe('/v2/audiences/aud_1/subscribers');
    expect(seen[2].url.searchParams.get('subscribed')).toBe('true');

    expect(await run({ action: deleteAudienceAction, props: { audience: 'aud_1' } })).toMatchObject({ deleted: true, alreadyRemoved: false });
    expect(await run({ action: listSuppressionsAction, props: { search: 'bad@example.com' } })).toMatchObject({ count: 1 });
  });
});

describe('templates & campaigns actions', () => {
  test('template CRUD and publish', async () => {
    const seen = stubFetch(replies([
      { status: 201, body: { data: { id: 'tem_1', name: 'Welcome', alias: 'welcome' } } },
      { body: { data: { id: 'tem_1', name: 'Welcome', alias: 'welcome', html: '<p>Hi</p>' } } },
      { body: { data: { id: 'tem_1', subject: 'Updated' } } },
      { body: { data: { id: 'tem_1', published_at: '2026-10-01T12:00:00Z' } } },
      { status: 404, body: { error: 'Not found' } },
    ]));

    expect(
      await run({ action: createTemplateAction, props: { name: 'Welcome', alias: 'welcome', editor: 'mjml', html: '<mjml></mjml>' } }),
    ).toEqual({ id: 'tem_1', name: 'Welcome', alias: 'welcome' });
    expect(seen[0].body).toEqual({ name: 'Welcome', alias: 'welcome', editor: 'mjml', source: '<mjml></mjml>' });

    expect(await run({ action: getTemplateAction, props: { template_id: 'welcome' } })).toMatchObject({ id: 'tem_1' });
    expect(await run({ action: updateTemplateAction, props: { template_id: 'tem_1', subject: 'Updated' } })).toMatchObject({ subject: 'Updated' });
    expect(await run({ action: publishTemplateAction, props: { template_id: 'tem_1' } })).toMatchObject({ published_at: '2026-10-01T12:00:00Z' });
    expect(await run({ action: deleteTemplateAction, props: { template_id: 'tem_1' } })).toEqual({ id: 'tem_1', deleted: false, alreadyRemoved: true });
  });

  test('campaign list, get, create, send, and cancel', async () => {
    const seen = stubFetch(replies([
      { status: 201, body: { id: 'cmp_1', name: 'Launch', status: 'draft' } },
      { body: { data: [{ id: 'cmp_1', name: 'Launch' }] } },
      { body: { id: 'cmp_1', name: 'Launch', status: 'draft' } },
      { body: { id: 'cmp_1', status: 'scheduled' } },
      { body: { id: 'cmp_1', status: 'canceled' } },
    ]));

    expect(
      await run({
        action: createCampaignAction,
        props: { name: 'Launch', subject: 'Hello', from_email: 'news@acme.com', content_type: 'html', content: '<p>Go</p>' },
      }),
    ).toMatchObject({ id: 'cmp_1', status: 'draft' });
    expect(await run({ action: listCampaignsAction, props: { search: 'Launch' } })).toMatchObject({ count: 1 });
    expect(await run({ action: getCampaignAction, props: { campaign_id: 'cmp_1' } })).toMatchObject({ id: 'cmp_1' });
    expect(
      await run({ action: sendCampaignAction, props: { campaign_id: 'cmp_1', audience_id: 'aud_1', scheduled_at: '2026-12-01T10:00:00Z' } }),
    ).toMatchObject({ status: 'scheduled' });
    expect(seen[3].url.pathname).toBe('/v2/campaigns/cmp_1/send');
    expect(await run({ action: cancelCampaignAction, props: { campaign_id: 'cmp_1' } })).toMatchObject({ status: 'canceled' });
    expect(seen[4].url.pathname).toBe('/v2/campaigns/cmp_1/cancel');
  });
});

describe('automations, forms, segments, domains, verifications, events & commerce actions', () => {
  test('automations list, trigger, and exit', async () => {
    const seen = stubFetch(replies([
      { body: { data: [{ id: 'aut_1', name: 'Onboarding', status: 'active' }] } },
      { body: { message: 'Automation triggered' } },
      { body: { data: { automation_id: 'aut_1', contact_id: 'con_1', canceled_runs: ['run_1'], unsubscribed: true } } },
    ]));

    expect(await run({ action: listAutomationsAction, props: { status: 'active', name: 'Onb' } })).toMatchObject({ count: 1 });
    expect(Object.fromEntries(seen[0].url.searchParams)).toEqual({
      'filter[name]': 'Onb',
      'filter[status]': 'active',
      per_page: '25',
      page: '1',
    });

    expect(
      await run({ action: triggerAutomationAction, props: { automation_id: 'aut_1', payload: { email: 'ada@example.com' } } }),
    ).toEqual({ automation_id: 'aut_1', message: 'Automation triggered' });
    expect(seen[1].body).toEqual({ payload: { email: 'ada@example.com' } });

    expect(
      await run({ action: exitAutomationAction, props: { automation_id: 'aut_1', email: 'ada@example.com', unsubscribe: true } }),
    ).toMatchObject({ canceled_runs: ['run_1'], unsubscribed: true });

    await expect(
      run({ action: exitAutomationAction, props: { automation_id: 'aut_1' } }),
    ).rejects.toThrow('Provide either Contact Email or Contact ID');
  });

  test('forms, segments, domains, bulk verifications, events batch/list, and commerce', async () => {
    const seen = stubFetch(replies([
      { body: { data: [{ id: 'frm_1', name: 'Signup' }] } },
      { body: { id: 'frm_1', name: 'Signup', status: 'active' } },
      { body: { data: [{ id: 'seg_1', name: 'VIPs', contacts_count: 12 }] } },
      { body: { data: [{ id: 'con_1', email: 'ada@example.com' }] } },
      { status: 409, body: { error: 'Exists', existing: { id: 'dom_1', name: 'mail.acme.com' } } },
      { body: { id: 'dom_1', name: 'mail.acme.com', verification_status: 'pending' } },
      { status: 404, body: { error: 'Not found' } },
      { status: 201, body: { id: 'evl_1', name: 'Import', status: 'queued', email_count: 2 } },
      { body: { id: 'evl_1', status: 'completed', email_count: 2 } },
      { body: { data: [{ email: 'ada@example.com', result: 'safe', score: 99 }] } },
      { status: 201, body: { data: [{ id: 'evt_1', type: 'c:a' }, { id: 'evt_2', type: 'c:b' }] } },
      { body: { data: [{ id: 'evt_1', type: 'c:a' }] } },
      { status: 201, body: { id: 'prod_1', object: 'product' } },
      { status: 201, body: { id: 'ord_1', object: 'order', total: 99 } },
      { status: 200, body: { id: 'cart_1', object: 'cart', total: 49 } },
    ]));

    expect(await run({ action: listFormsAction, props: {} })).toMatchObject({ count: 1 });
    expect(await run({ action: getFormAction, props: { form_id: 'frm_1' } })).toMatchObject({ id: 'frm_1' });
    expect(await run({ action: listSegmentsAction, props: { with_counts: true } })).toMatchObject({ count: 1 });
    expect(await run({ action: listSegmentContactsAction, props: { segment_id: 'seg_1' } })).toMatchObject({ count: 1 });
    expect(await run({ action: createDomainAction, props: { name: 'mail.acme.com', outgoing: true } })).toMatchObject({ id: 'dom_1' });
    expect(await run({ action: deleteDomainAction, props: { domain: 'dom_1' } })).toMatchObject({ alreadyRemoved: true });
    expect(await run({ action: createVerificationListAction, props: { name: 'Import', emails: ['a@b.co', 'c@d.co'] } })).toMatchObject({ id: 'evl_1' });
    expect(await run({ action: getVerificationListAction, props: { list_id: 'evl_1' } })).toMatchObject({ status: 'completed' });
    expect(await run({ action: getVerificationListResultsAction, props: { list_id: 'evl_1', result: 'safe' } })).toMatchObject({ count: 1 });
    expect(
      await run({ action: trackEventsBatchAction, props: { events: [{ type: 'c:a', email: 'a@b.co' }, { type: 'c:b', email: 'c@d.co' }] } }),
    ).toMatchObject({ count: 2 });
    expect(await run({ action: listEventsAction, props: { scope: 'custom', type: 'c:a' } })).toMatchObject({ count: 1 });
    expect(await run({ action: upsertProductAction, props: { id: 'prod_1', title: 'Pro Plan', price: 99, currency: 'USD' } })).toMatchObject({ id: 'prod_1' });
    expect(await run({ action: createOrderAction, props: { id: 'ord_1', email: 'ada@example.com', total: 99, currency: 'USD', items: [{ sku: 'PRO', qty: 1 }] } })).toMatchObject({ id: 'ord_1' });
    expect(await run({ action: upsertCartAction, props: { id: 'cart_1', email: 'ada@example.com', total: 49, currency: 'USD' } })).toMatchObject({ id: 'cart_1' });
    expect(seen).toHaveLength(15);
  });
});
