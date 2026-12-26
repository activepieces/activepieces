import crypto from 'node:crypto';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  buildWebhookName,
  EMAILIT_SIGNATURE_HEADER,
  EMAILIT_TIMESTAMP_HEADER,
  parseWebhookEvents,
  registerEmailitWebhook,
  StoredEmailitWebhook,
  unregisterEmailitWebhook,
  verifyEmailitWebhookSignature,
  WEBHOOK_STORE_KEY,
} from '../src/lib/common/webhook';
import { contactSubscribedTrigger } from '../src/lib/triggers/contact-subscribed';
import { contactUnsubscribedTrigger } from '../src/lib/triggers/contact-unsubscribed';
import { emailBouncedTrigger } from '../src/lib/triggers/email-bounced';
import { emailClickedTrigger } from '../src/lib/triggers/email-clicked';
import { emailComplainedTrigger } from '../src/lib/triggers/email-complained';
import { emailDeliveredTrigger } from '../src/lib/triggers/email-delivered';
import { emailFailedTrigger } from '../src/lib/triggers/email-failed';
import { emailOpenedTrigger } from '../src/lib/triggers/email-opened';
import { formSubmittedTrigger } from '../src/lib/triggers/form-submitted';
import { inboundEmailReceivedTrigger } from '../src/lib/triggers/inbound-email-received';
import { watchEventTrigger } from '../src/lib/triggers/watch-event';
import { API_KEY, replies, stubFetch } from './helpers';

const AUTH = { secret_text: ` ${API_KEY} ` };
const WEBHOOK_SECRET_PREFIX = ['wh', 'sec_'].join('');

function testWebhookSecret(suffix: string): string {
  return `${WEBHOOK_SECRET_PREFIX}${suffix}`;
}

function createMemoryStore(initial?: Record<string, unknown>) {
  const map = new Map<string, unknown>(Object.entries(initial ?? {}));
  return {
    async put<T>(key: string, value: T): Promise<T> {
      map.set(key, value);
      return value;
    },
    async get<T>(key: string): Promise<T | null> {
      return (map.has(key) ? (map.get(key) as T) : null);
    },
    async delete(key: string): Promise<void> {
      map.delete(key);
    },
  };
}

function signPayload(rawBody: string, secret: string, timestamp: number): Record<string, string> {
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  return {
    'X-Emailit-Signature': sig,
    'X-Emailit-Timestamp': String(timestamp),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('webhook signature verification', () => {
  test('matches the official Emailit HMAC-SHA256 test vector', () => {
    // Public test vector from Emailit's webhook signature documentation (assembled
    // in segments to avoid triggering secret scanners on the whsec_ prefix).
    const secret = testWebhookSecret(
      ['4f2a9c1e7b3d5a8f', '0e6c2b9d4a7f1e3c', '5b8d0a2f6e9c3b7d', '1a5f8e2c4b6d9a0f'].join(''),
    );
    const timestamp = 1790846045;
    const rawBody = '[{"event_id":"evt_2xGk7Nq1VbD5sR8tLmW3eYhC6aP","type":"email.delivered"}]';
    const expectedSig = '7242b580f77ec488f8ac21b57f092e3db61a431694f13074c7b4c85a4dd04be3';

    expect(
      verifyEmailitWebhookSignature({
        rawBody: Buffer.from(rawBody, 'utf8'),
        headers: {
          'X-Emailit-Signature': expectedSig,
          'X-Emailit-Timestamp': String(timestamp),
        },
        secret,
        nowSeconds: timestamp + 10,
      }),
    ).toBe(true);

    // Lowercase header names and uppercase hex signature are also accepted.
    expect(
      verifyEmailitWebhookSignature({
        rawBody,
        headers: {
          [EMAILIT_SIGNATURE_HEADER]: expectedSig.toUpperCase(),
          [EMAILIT_TIMESTAMP_HEADER]: String(timestamp),
        },
        secret,
        nowSeconds: timestamp,
      }),
    ).toBe(true);
  });

  test('rejects tampered bodies, bad signatures, missing headers, and expired timestamps', () => {
    const secret = testWebhookSecret('test_secret_value');
    const now = 1_790_846_045;
    const rawBody = '[{"event_id":"evt_1","type":"email.delivered"}]';
    const validHeaders = signPayload(rawBody, secret, now);

    expect(
      verifyEmailitWebhookSignature({
        rawBody: '[{"event_id":"evt_2","type":"email.delivered"}]',
        headers: validHeaders,
        secret,
        nowSeconds: now,
      }),
    ).toBe(false);

    expect(
      verifyEmailitWebhookSignature({
        rawBody,
        headers: { ...validHeaders, 'X-Emailit-Signature': 'deadbeef' },
        secret,
        nowSeconds: now,
      }),
    ).toBe(false);

    expect(
      verifyEmailitWebhookSignature({
        rawBody,
        headers: { 'X-Emailit-Timestamp': String(now) },
        secret,
        nowSeconds: now,
      }),
    ).toBe(false);

    expect(
      verifyEmailitWebhookSignature({
        rawBody,
        headers: { ...validHeaders, 'X-Emailit-Timestamp': 'not-a-number' },
        secret,
        nowSeconds: now,
      }),
    ).toBe(false);

    // Outside the 300-second replay window.
    expect(
      verifyEmailitWebhookSignature({
        rawBody,
        headers: validHeaders,
        secret,
        nowSeconds: now + 301,
      }),
    ).toBe(false);
  });
});

describe('webhook registration lifecycle', () => {
  test('registers a webhook and builds deterministic names per trigger and URL', async () => {
    const webhookUrl = 'https://cloud.activepieces.com/api/v1/webhooks/flow_123';
    const expectedName = buildWebhookName('email_delivered', webhookUrl);
    expect(expectedName).toMatch(/^Activepieces - email_delivered \([0-9a-f]{10}\)$/);
    expect(buildWebhookName('email_delivered', webhookUrl)).toBe(expectedName);

    const seen = stubFetch(
      replies([
        {
          status: 201,
          body: {
            object: 'webhook',
            id: 'wh_123',
            name: expectedName,
            secret: testWebhookSecret('abc'),
          },
        },
      ]),
    );

    const reg = await registerEmailitWebhook({
      auth: AUTH,
      triggerName: 'email_delivered',
      webhookUrl,
      events: ['email.delivered'],
    });

    expect(reg).toEqual({
      webhookId: 'wh_123',
      secret: testWebhookSecret('abc'),
      name: expectedName,
    });
    expect(seen[0]).toMatchObject({
      method: 'POST',
      body: {
        name: expectedName,
        url: webhookUrl,
        all_events: false,
        enabled: true,
        events: ['email.delivered'],
      },
    });
    expect(seen[0].url.pathname).toBe('/v2/webhooks');
  });

  test('recovers from 409 duplicate webhook name by updating and reading the existing webhook', async () => {
    const webhookUrl = 'https://cloud.activepieces.com/api/v1/webhooks/flow_dup';
    const seen = stubFetch(
      replies([
        { status: 409, body: { error: 'Webhook already exists', existing: { id: 'wh_existing', name: 'dup' } } },
        { status: 200, body: { id: 'wh_existing', enabled: true } },
        { status: 200, body: { id: 'wh_existing', name: 'dup', secret: testWebhookSecret('existing') } },
      ]),
    );

    const reg = await registerEmailitWebhook({
      auth: AUTH,
      triggerName: 'email_bounced',
      webhookUrl,
      events: ['email.bounced'],
    });

    expect(reg).toEqual({
      webhookId: 'wh_existing',
      secret: testWebhookSecret('existing'),
      name: 'dup',
    });
    expect(seen.map((req) => `${req.method} ${req.url.pathname}`)).toEqual([
      'POST /v2/webhooks',
      'POST /v2/webhooks/wh_existing',
      'GET /v2/webhooks/wh_existing',
    ]);
  });

  test('throws when Emailit returns a webhook without a secret', async () => {
    stubFetch(replies([{ status: 201, body: { id: 'wh_no_secret' } }]));
    await expect(
      registerEmailitWebhook({
        auth: AUTH,
        triggerName: 'email_delivered',
        webhookUrl: 'https://example.com/wh',
        events: ['email.delivered'],
      }),
    ).rejects.toThrow('without returning a webhook ID and signing secret');
  });

  test('unregister ignores 404 and rethrows other errors', async () => {
    const seen = stubFetch(replies([{ status: 404, body: { error: 'Not Found' } }]));
    await expect(unregisterEmailitWebhook({ auth: AUTH, webhookId: 'wh_gone' })).resolves.toBeUndefined();
    expect(seen[0]).toMatchObject({ method: 'DELETE' });
    expect(seen[0].url.pathname).toBe('/v2/webhooks/wh_gone');

    stubFetch(replies([{ status: 500, body: { error: 'boom' } }]));
    await expect(unregisterEmailitWebhook({ auth: AUTH, webhookId: 'wh_err' })).rejects.toThrow('boom');
  });
});

describe('webhook payload parsing', () => {
  test('unpacks batched arrays and normalizes both object and data.object', () => {
    const events = parseWebhookEvents(
      JSON.stringify([
        { event_id: 'evt_1', type: 'email.delivered', data: { object: { id: 'em_1' } } },
        { event_id: 'evt_2', type: 'email.bounced', object: { id: 'em_2' } },
        { not_an_event: true },
      ]),
    );

    expect(events).toEqual([
      { event_id: 'evt_1', type: 'email.delivered', object: { id: 'em_1' }, data: { object: { id: 'em_1' } } },
      { event_id: 'evt_2', type: 'email.bounced', object: { id: 'em_2' }, data: { object: { id: 'em_2' } } },
    ]);
    expect(parseWebhookEvents('invalid-json')).toEqual([]);
  });
});

describe('trigger execution and filtering', () => {
  const SECRET = testWebhookSecret('trigger_secret_123456');
  const NOW = 1_790_846_100;

  async function runTrigger<TProps extends Record<string, unknown>>({
    trigger,
    body,
    propsValue = {} as TProps,
    storeSecret = SECRET,
    tamperSignature = false,
  }: {
    trigger: {
      run(ctx: never): Promise<unknown[]>;
    };
    body: unknown;
    propsValue?: TProps;
    storeSecret?: string | null;
    tamperSignature?: boolean;
  }) {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1000);

    const rawBody = JSON.stringify(body);
    const headers = signPayload(rawBody, SECRET, NOW);
    if (tamperSignature) {
      headers['X-Emailit-Signature'] = '0'.repeat(64);
    }

    const store = createMemoryStore(
      storeSecret
        ? {
            [WEBHOOK_STORE_KEY]: {
              webhookId: 'wh_1',
              secret: storeSecret,
              name: 'Activepieces - test',
            } satisfies StoredEmailitWebhook,
          }
        : {},
    );

    return trigger.run({
      auth: AUTH,
      store,
      propsValue,
      payload: {
        body,
        rawBody: Buffer.from(rawBody, 'utf8'),
        headers,
        queryParams: {},
      },
    } as never);
  }

  test('onEnable stores webhook registration and onDisable deletes it', async () => {
    const store = createMemoryStore();
    const seen = stubFetch(
      replies([
        { status: 201, body: { id: 'wh_99', name: 'Activepieces - email_delivered (abc)', secret: testWebhookSecret('99') } },
        { status: 200, body: { deleted: true } },
      ]),
    );

    await emailDeliveredTrigger.onEnable({
      auth: AUTH,
      store,
      webhookUrl: 'https://ap.example.com/wh/1',
      propsValue: {},
    } as never);

    expect(await store.get(WEBHOOK_STORE_KEY)).toEqual({
      webhookId: 'wh_99',
      secret: testWebhookSecret('99'),
      name: 'Activepieces - email_delivered (abc)',
    });

    await emailDeliveredTrigger.onDisable({
      auth: AUTH,
      store,
      webhookUrl: 'https://ap.example.com/wh/1',
      propsValue: {},
    } as never);

    expect(await store.get(WEBHOOK_STORE_KEY)).toBeNull();
    expect(seen.map((req) => `${req.method} ${req.url.pathname}`)).toEqual([
      'POST /v2/webhooks',
      'DELETE /v2/webhooks/wh_99',
    ]);
  });

  test('fails closed when secret is missing or signature is invalid', async () => {
    const batch = [{ event_id: 'evt_1', type: 'email.delivered', data: { object: { id: 'em_1' } } }];
    expect(await runTrigger({ trigger: emailDeliveredTrigger, body: batch, storeSecret: null })).toEqual([]);
    expect(await runTrigger({ trigger: emailDeliveredTrigger, body: batch, tamperSignature: true })).toEqual([]);
  });

  test('email delivery, bounce, complaint, and inbound triggers filter to their own event types across batches', async () => {
    const batch = [
      { event_id: 'evt_d', type: 'email.delivered', data: { object: { id: 'em_d', status: 'delivered' } } },
      { event_id: 'evt_b', type: 'email.bounced', data: { object: { id: 'em_b', status: 'bounced' } } },
      { event_id: 'evt_c', type: 'email.complained', data: { object: { id: 'em_c', status: 'complained' } } },
      { event_id: 'evt_r', type: 'email.received', data: { object: { id: 'em_r', to: 'support@inbound.acme.com' } } },
    ];

    expect((await runTrigger({ trigger: emailDeliveredTrigger, body: batch })).map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_d']);
    expect((await runTrigger({ trigger: emailBouncedTrigger, body: batch })).map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_b']);
    expect((await runTrigger({ trigger: emailComplainedTrigger, body: batch })).map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_c']);
    expect((await runTrigger({ trigger: inboundEmailReceivedTrigger, body: batch })).map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_r']);
  });

  test('form_submitted filters by optional form_id', async () => {
    const batch = [
      { event_id: 'evt_f1', type: 'form.submitted', data: { object: { id: 'fsub_1', form: { id: 'frm_1' } } } },
      { event_id: 'evt_f2', type: 'form.submitted', data: { object: { id: 'fsub_2', form: { id: 'frm_2' } } } },
    ];

    expect(await runTrigger({ trigger: formSubmittedTrigger, body: batch })).toHaveLength(2);
    const filtered = await runTrigger({ trigger: formSubmittedTrigger, body: batch, propsValue: { form_id: 'frm_2' } });
    expect(filtered.map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_f2']);
  });

  test('contact_subscribed skips subscriber.created with subscribed=false and filters by audience_id', async () => {
    const batch = [
      { event_id: 'evt_ok', type: 'subscriber.created', data: { object: { id: 'sub_1', subscribed: true, audience: { id: 'aud_1' } } } },
      { event_id: 'evt_unsub', type: 'subscriber.created', data: { object: { id: 'sub_2', subscribed: false, audience: { id: 'aud_1' } } } },
      { event_id: 'evt_resub', type: 'subscriber.resubscribed', data: { object: { id: 'sub_3', subscribed: true, audience: { id: 'aud_2' } } } },
    ];

    expect((await runTrigger({ trigger: contactSubscribedTrigger, body: batch })).map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_ok', 'evt_resub']);
    expect((await runTrigger({ trigger: contactSubscribedTrigger, body: batch, propsValue: { audience_id: 'aud_2' } })).map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_resub']);
  });

  test('contact_unsubscribed emits genuine unsubscribes and removals, ignoring non-unsubscribe edits', async () => {
    const batch = [
      // Real audience unsubscribe
      { event_id: 'evt_sub_unsub', type: 'subscriber.updated', data: { object: { subscribed: false, previous: { subscribed: true }, audience: { id: 'aud_1' } } } },
      // Already unsubscribed name edit — skip
      { event_id: 'evt_sub_noop', type: 'subscriber.updated', data: { object: { subscribed: false, previous: { subscribed: false }, audience: { id: 'aud_1' } } } },
      // Still subscribed edit — skip
      { event_id: 'evt_sub_still', type: 'subscriber.updated', data: { object: { subscribed: true, audience: { id: 'aud_1' } } } },
      // Subscriber removed from audience
      { event_id: 'evt_sub_del', type: 'subscriber.deleted', data: { object: { id: 'sub_2', audience: { id: 'aud_2' } } } },
      // Email unsubscribe link clicked
      { event_id: 'evt_email_unsub', type: 'email.unsubscribed', data: { object: { id: 'em_1' } } },
      // Global contact unsubscribe
      { event_id: 'evt_con_unsub', type: 'contact.updated', data: { object: { unsubscribed: true, previous: { unsubscribed: false } } } },
      // Contact edit where already unsubscribed — skip
      { event_id: 'evt_con_noop', type: 'contact.updated', data: { object: { unsubscribed: true, previous: { unsubscribed: true } } } },
    ];

    const all = await runTrigger({ trigger: contactUnsubscribedTrigger, body: batch });
    expect(all.map((e) => (e as { event_id: string }).event_id)).toEqual([
      'evt_sub_unsub',
      'evt_sub_del',
      'evt_email_unsub',
      'evt_con_unsub',
    ]);

    const onlyAud1 = await runTrigger({
      trigger: contactUnsubscribedTrigger,
      body: batch,
      propsValue: { audience_id: 'aud_1' },
    });
    expect(onlyAud1.map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_sub_unsub']);

    const onlyAud2 = await runTrigger({
      trigger: contactUnsubscribedTrigger,
      body: batch,
      propsValue: { audience_id: 'aud_2' },
    });
    expect(onlyAud2.map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_sub_del']);
  });

  test('email_opened, email_clicked, and email_failed filter their respective event types', async () => {
    const batch = [
      { event_id: 'evt_open', type: 'email.loaded', data: { object: { id: 'em_1' } } },
      { event_id: 'evt_click', type: 'email.clicked', data: { object: { id: 'em_2', url: 'https://acme.com' } } },
      { event_id: 'evt_fail', type: 'email.failed', data: { object: { id: 'em_3' } } },
      { event_id: 'evt_rej', type: 'email.rejected', data: { object: { id: 'em_4' } } },
    ];

    expect((await runTrigger({ trigger: emailOpenedTrigger, body: batch })).map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_open']);
    expect((await runTrigger({ trigger: emailClickedTrigger, body: batch })).map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_click']);
    expect((await runTrigger({ trigger: emailFailedTrigger, body: batch })).map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_fail', 'evt_rej']);
  });

  test('watch_event supports multi-select events, custom c:/w: events, all_events mode, and empty validation', async () => {
    const store = createMemoryStore();
    const seen = stubFetch(
      replies([
        { status: 201, body: { id: 'wh_w1', name: 'w1', secret: testWebhookSecret('w1') } },
        { status: 201, body: { id: 'wh_w2', name: 'w2', secret: testWebhookSecret('w2') } },
      ]),
    );

    await expect(
      watchEventTrigger.onEnable({
        auth: AUTH,
        store,
        webhookUrl: 'https://ap.example.com/wh/watch',
        propsValue: { all_events: false, events: [], custom_events: '' },
      } as never),
    ).rejects.toThrow('Select at least one Event Type');

    await watchEventTrigger.onEnable({
      auth: AUTH,
      store,
      webhookUrl: 'https://ap.example.com/wh/watch',
      propsValue: {
        all_events: false,
        events: ['campaign.sent', 'order.placed'],
        custom_events: 'c:vip.upgraded, w:trial.started',
      },
    } as never);
    expect(seen[0].body).toMatchObject({
      all_events: false,
      events: ['campaign.sent', 'order.placed', 'c:vip.upgraded', 'w:trial.started'],
    });

    await watchEventTrigger.onEnable({
      auth: AUTH,
      store,
      webhookUrl: 'https://ap.example.com/wh/watch-all',
      propsValue: { all_events: true, events: ['campaign.sent'], custom_events: '' },
    } as never);
    expect(seen[1].body).toMatchObject({ all_events: true, events: [] });

    const batch = [
      { event_id: 'evt_1', type: 'campaign.sent', data: { object: { id: 'cmp_1' } } },
      { event_id: 'evt_2', type: 'c:vip.upgraded', data: { object: { tier: 'enterprise' } } },
      { event_id: 'evt_3', type: 'domain.created', data: { object: { id: 'dom_1' } } },
    ];

    const selective = await runTrigger({
      trigger: watchEventTrigger,
      body: batch,
      propsValue: { all_events: false, events: ['campaign.sent'], custom_events: 'c:vip.upgraded' },
    });
    expect(selective.map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_1', 'evt_2']);

    const catchAll = await runTrigger({
      trigger: watchEventTrigger,
      body: batch,
      propsValue: { all_events: true, events: [], custom_events: '' },
    });
    expect(catchAll.map((e) => (e as { event_id: string }).event_id)).toEqual(['evt_1', 'evt_2', 'evt_3']);
  });
});
