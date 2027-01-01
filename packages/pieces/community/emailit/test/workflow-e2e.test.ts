import crypto from 'node:crypto';
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { emailit } from '../src';
import { createAudienceAction } from '../src/lib/actions/audiences';
import { exitAutomationAction, triggerAutomationAction } from '../src/lib/actions/automations';
import { createCampaignAction, sendCampaignAction } from '../src/lib/actions/campaigns';
import { createOrderAction, upsertCartAction } from '../src/lib/actions/commerce';
import { addContactTagsAction, removeContactTagsAction, updateContactScoreAction } from '../src/lib/actions/contacts';
import { getEmailBodyAction } from '../src/lib/actions/get-email-body';
import { sendEmailAction } from '../src/lib/actions/send-email';
import { createTemplateAction, publishTemplateAction } from '../src/lib/actions/templates';
import { trackEventAction } from '../src/lib/actions/track-event';
import { upsertContactAction } from '../src/lib/actions/upsert-contact';
import { verifyEmailAddressAction } from '../src/lib/actions/verify-email-address';
import { emailitAuth } from '../src/lib/auth';
import { EMAILIT_API_BASE } from '../src/lib/common/client';
import { formSubmittedTrigger } from '../src/lib/triggers/form-submitted';
import { inboundEmailReceivedTrigger } from '../src/lib/triggers/inbound-email-received';
import { watchEventTrigger } from '../src/lib/triggers/watch-event';

const VALID_API_KEY = 'em_workflow_live_test_key';
const SECRET_PREFIX = ['wh', 'sec_'].join('');

function createMemoryStore() {
  const map = new Map<string, unknown>();
  return {
    async put<T>(key: string, value: T): Promise<T> {
      map.set(key, value);
      return value;
    },
    async get<T>(key: string): Promise<T | null> {
      return map.has(key) ? (map.get(key) as T) : null;
    },
    async delete(key: string): Promise<void> {
      map.delete(key);
    },
  };
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text) as Record<string, unknown>);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function signWebhookDelivery(rawBody: string, secret: string, timestamp: number): Record<string, string> {
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  return {
    'X-Emailit-Signature': signature,
    'X-Emailit-Timestamp': String(timestamp),
  };
}

describe('full end-to-end Activepieces workflow integration over real local HTTP', () => {
  let server: http.Server;
  let baseUrl: string;
  let seq = 1;
  const originalFetch = globalThis.fetch;

  // Stateful in-memory Emailit API v2 simulator
  const state = {
    webhooks: new Map<string, { id: string; name: string; url: string; events: string[]; all_events: boolean; secret: string }>(),
    audiences: new Map<string, { id: string; name: string }>(),
    contacts: new Map<string, { id: string; email: string; first_name?: string; tags: string[]; score: number; audiences: Array<{ id: string }> }>(),
    templates: new Map<string, { id: string; name: string; alias: string; html?: string; published_at: string | null }>(),
    emails: new Map<string, { id: string; from: string; to: string[]; subject: string; html?: string; text?: string; status: string }>(),
    campaigns: new Map<string, { id: string; name: string; status: string }>(),
    events: [] as Array<{ id: string; type: string; email?: string; properties?: unknown }>,
    orders: new Map<string, { id: string; email?: string; total: number }>(),
    carts: new Map<string, { id: string; email?: string; total?: number }>(),
    automationRuns: [] as Array<{ automationId: string; payload: unknown }>,
    exitedContacts: [] as Array<{ automationId: string; email?: string; unsubscribe?: boolean }>,
  };

  function sendJson(res: http.ServerResponse, status: number, body: unknown) {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  }

  beforeAll(async () => {
    server = http.createServer(async (req, res) => {
      const authHeader = req.headers['authorization'];
      if (authHeader !== `Bearer ${VALID_API_KEY}`) {
        return sendJson(res, 401, { error: 'Unauthorized', message: 'Invalid API key' });
      }

      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const method = (req.method ?? 'GET').toUpperCase();
      const body = method === 'GET' ? {} : await readJsonBody(req);
      const path = url.pathname;

      // Auth validation
      if (method === 'GET' && path === '/v2/domains') {
        return sendJson(res, 200, { data: [{ id: 'dom_1', name: 'acme.com', verification_status: 'verified' }] });
      }

      // Webhooks register / delete
      if (method === 'POST' && path === '/v2/webhooks') {
        const id = `wh_${seq++}`;
        const secret = `${SECRET_PREFIX}${crypto.randomBytes(16).toString('hex')}`;
        const record = {
          id,
          name: String(body['name'] ?? id),
          url: String(body['url'] ?? ''),
          events: Array.isArray(body['events']) ? (body['events'] as string[]) : [],
          all_events: body['all_events'] === true,
          secret,
        };
        state.webhooks.set(id, record);
        return sendJson(res, 201, { object: 'webhook', ...record });
      }
      const whMatch = path.match(/^\/v2\/webhooks\/([^/]+)$/);
      if (whMatch && method === 'DELETE') {
        const existed = state.webhooks.delete(decodeURIComponent(whMatch[1]));
        return sendJson(res, existed ? 200 : 404, existed ? { deleted: true } : { error: 'Not found' });
      }

      // Email verification
      if (method === 'POST' && path === '/v2/email-verifications') {
        return sendJson(res, 200, {
          data: { id: `ev_${seq++}`, email: body['email'], result: 'safe', risk: 'low', score: 98 },
        });
      }

      // Audiences
      if (method === 'POST' && path === '/v2/audiences') {
        const id = `aud_${seq++}`;
        const audience = { id, name: String(body['name']) };
        state.audiences.set(id, audience);
        return sendJson(res, 201, { object: 'audience', ...audience });
      }

      // Contacts lookup / create / update / tags / score
      const contactMatch = path.match(/^\/v2\/contacts\/([^/]+)$/);
      if (contactMatch && method === 'GET') {
        const key = decodeURIComponent(contactMatch[1]);
        const found = Array.from(state.contacts.values()).find((c) => c.id === key || c.email === key);
        return sendJson(res, found ? 200 : 404, found ?? { error: 'Contact not found' });
      }
      if (method === 'POST' && path === '/v2/contacts') {
        const id = `con_${seq++}`;
        const contact = {
          id,
          email: String(body['email']),
          first_name: typeof body['first_name'] === 'string' ? body['first_name'] : undefined,
          tags: [],
          score: 0,
          audiences: Array.isArray(body['audiences']) ? (body['audiences'] as string[]).map((a) => ({ id: a })) : [],
        };
        state.contacts.set(id, contact);
        return sendJson(res, 201, contact);
      }
      const contactTagsMatch = path.match(/^\/v2\/contacts\/([^/]+)\/tags$/);
      if (contactTagsMatch && (method === 'POST' || method === 'DELETE')) {
        const key = decodeURIComponent(contactTagsMatch[1]);
        const found = Array.from(state.contacts.values()).find((c) => c.id === key || c.email === key);
        if (!found) return sendJson(res, 404, { error: 'Contact not found' });
        const incoming = Array.isArray(body['tags']) ? (body['tags'] as string[]) : [];
        if (method === 'POST') {
          found.tags = Array.from(new Set([...found.tags, ...incoming]));
        } else {
          const toRemove = new Set(incoming);
          found.tags = found.tags.filter((t) => !toRemove.has(t));
        }
        return sendJson(res, 200, { data: { id: found.id, email: found.email, tags: found.tags, changed: incoming } });
      }
      const contactScoreMatch = path.match(/^\/v2\/contacts\/([^/]+)\/score$/);
      if (contactScoreMatch && method === 'POST') {
        const key = decodeURIComponent(contactScoreMatch[1]);
        const found = Array.from(state.contacts.values()).find((c) => c.id === key || c.email === key);
        if (!found) return sendJson(res, 404, { error: 'Contact not found' });
        const prev = found.score;
        const delta = Number(body['value']);
        found.score = body['operation'] === 'set' ? delta : body['operation'] === 'subtract' ? prev - delta : prev + delta;
        return sendJson(res, 200, { data: { id: found.id, email: found.email, score: found.score, previous_score: prev } });
      }

      // Templates
      if (method === 'POST' && path === '/v2/templates') {
        const id = `tem_${seq++}`;
        const tpl = {
          id,
          name: String(body['name']),
          alias: String(body['alias']),
          html: typeof body['html'] === 'string' ? body['html'] : undefined,
          published_at: null,
        };
        state.templates.set(id, tpl);
        return sendJson(res, 201, { data: tpl });
      }
      const tplPubMatch = path.match(/^\/v2\/templates\/([^/]+)\/publish$/);
      if (tplPubMatch && method === 'POST') {
        const tpl = state.templates.get(decodeURIComponent(tplPubMatch[1]));
        if (!tpl) return sendJson(res, 404, { error: 'Not found' });
        tpl.published_at = '2026-10-01T12:00:00Z';
        return sendJson(res, 200, { data: tpl });
      }

      // Emails send & body
      if (method === 'POST' && path === '/v2/emails') {
        const id = `em_${seq++}`;
        const email = {
          id,
          from: String(body['from']),
          to: Array.isArray(body['to']) ? (body['to'] as string[]) : [String(body['to'])],
          subject: String(body['subject'] ?? ''),
          html: typeof body['html'] === 'string' ? body['html'] : undefined,
          text: typeof body['text'] === 'string' ? body['text'] : undefined,
          status: 'accepted',
        };
        state.emails.set(id, email);
        return sendJson(res, 201, { object: 'email', ...email });
      }
      const emailBodyMatch = path.match(/^\/v2\/emails\/([^/]+)\/body$/);
      if (emailBodyMatch && method === 'GET') {
        const found = state.emails.get(decodeURIComponent(emailBodyMatch[1]));
        if (!found) return sendJson(res, 404, { error: 'Not found' });
        return sendJson(res, 200, { text: found.text ?? '', html: found.html ?? '' });
      }

      // Events
      if (method === 'POST' && path === '/v2/events') {
        const event = {
          id: `evt_${seq++}`,
          object: 'event',
          type: String(body['type']),
          email: typeof body['email'] === 'string' ? body['email'] : undefined,
          properties: body['properties'],
          created_at: '2026-10-01T12:10:00Z',
        };
        state.events.push(event);
        return sendJson(res, 201, event);
      }

      // Automations
      const autTrigMatch = path.match(/^\/v2\/automations\/([^/]+)\/trigger$/);
      if (autTrigMatch && method === 'POST') {
        state.automationRuns.push({ automationId: decodeURIComponent(autTrigMatch[1]), payload: body['payload'] });
        return sendJson(res, 200, { message: 'Triggered' });
      }
      const autExitMatch = path.match(/^\/v2\/automations\/([^/]+)\/exit$/);
      if (autExitMatch && method === 'POST') {
        const automationId = decodeURIComponent(autExitMatch[1]);
        state.exitedContacts.push({
          automationId,
          email: typeof body['email'] === 'string' ? body['email'] : undefined,
          unsubscribe: body['unsubscribe'] === true,
        });
        return sendJson(res, 200, { data: { automation_id: automationId, contact_id: 'con_1', canceled_runs: ['run_1'], unsubscribed: body['unsubscribe'] === true } });
      }

      // Campaigns
      if (method === 'POST' && path === '/v2/campaigns') {
        const id = `cmp_${seq++}`;
        const cmp = { id, name: String(body['name']), status: 'draft' };
        state.campaigns.set(id, cmp);
        return sendJson(res, 201, { object: 'campaign', ...cmp });
      }
      const cmpSendMatch = path.match(/^\/v2\/campaigns\/([^/]+)\/send$/);
      if (cmpSendMatch && method === 'POST') {
        const cmp = state.campaigns.get(decodeURIComponent(cmpSendMatch[1]));
        if (!cmp) return sendJson(res, 404, { error: 'Not found' });
        cmp.status = 'sending';
        return sendJson(res, 200, { object: 'campaign', ...cmp });
      }

      // Commerce
      if (method === 'POST' && path === '/v2/carts') {
        const id = String(body['id']);
        const cart = { id, email: typeof body['email'] === 'string' ? body['email'] : undefined, total: Number(body['total'] ?? 0) };
        state.carts.set(id, cart);
        return sendJson(res, 200, { object: 'cart', ...cart });
      }
      if (method === 'POST' && path === '/v2/orders') {
        const id = String(body['id'] ?? `ord_${seq++}`);
        const order = { id, email: typeof body['email'] === 'string' ? body['email'] : undefined, total: Number(body['total']) };
        state.orders.set(id, order);
        return sendJson(res, 201, { object: 'order', ...order });
      }

      return sendJson(res, 404, { error: `Unhandled route ${method} ${path}` });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind local mock server');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;

    // Route real outbound requests targeting https://api.emailit.com/v2/* to our live local HTTP server.
    vi.stubGlobal('fetch', (input: string | URL, init?: RequestInit) => {
      const target = String(input);
      const rewritten = target.startsWith(EMAILIT_API_BASE)
        ? `${baseUrl}/v2${target.slice(EMAILIT_API_BASE.length)}`
        : target;
      const cleanInit = init ? { ...init } : undefined;
      if (cleanInit && 'dispatcher' in cleanInit) {
        delete (cleanInit as Record<string, unknown>)['dispatcher'];
      }
      return originalFetch(rewritten, cleanInit);
    });
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  });

  const auth = { secret_text: VALID_API_KEY };
  const serverCtx = { apiUrl: 'http://localhost:3000/api/', publicUrl: 'http://localhost:4200/', token: 'x' };

  function execAction<TProps extends Record<string, unknown>>(
    action: { run(ctx: never): Promise<unknown> },
    propsValue: TProps,
  ) {
    return action.run({ auth, propsValue, server: serverCtx } as never);
  }

  test('Workflow 1: Auth → Form Submitted trigger → Verify → Audience + Contact + Tags + Score → Template + Send Email → Track Event + Trigger Automation → Disable trigger', async () => {
    // 1. Validate connection
    expect(await emailitAuth.validate?.({ auth: VALID_API_KEY, server: { ...serverCtx, mintOidcToken: async () => '' } })).toEqual({ valid: true });
    expect(await emailitAuth.validate?.({ auth: 'bad_key', server: { ...serverCtx, mintOidcToken: async () => '' } })).toMatchObject({ valid: false });

    // 2. Enable Form Submitted trigger
    const store = createMemoryStore();
    await formSubmittedTrigger.onEnable({
      auth,
      store,
      webhookUrl: 'https://ap.example.com/webhooks/lead-capture',
      propsValue: { form_id: 'frm_signup' },
    } as never);
    expect(state.webhooks.size).toBe(1);
    const registered = Array.from(state.webhooks.values())[0];

    // 3. Dispatch real signed webhook payload from Emailit simulator
    const deliveryPayload = [
      {
        event_id: 'evt_form_1',
        type: 'form.submitted',
        data: {
          object: {
            id: 'fsub_1',
            form: { id: 'frm_signup', name: 'Newsletter' },
            payload: { email: 'ada@example.com', first_name: 'Ada' },
          },
        },
      },
    ];
    const rawBody = JSON.stringify(deliveryPayload);
    const headers = signWebhookDelivery(rawBody, registered.secret, Math.floor(Date.now() / 1000));

    const emitted = await formSubmittedTrigger.run({
      auth,
      store,
      propsValue: { form_id: 'frm_signup' },
      payload: { body: deliveryPayload, rawBody: Buffer.from(rawBody, 'utf8'), headers, queryParams: {} },
    } as never);
    expect(emitted).toHaveLength(1);
    const submittedEmail = ((emitted[0] as { object: { payload: { email: string } } }).object.payload.email);

    // 4. Verify address
    const verification = await execAction(verifyEmailAddressAction, { email: submittedEmail, mode: 'fast' });
    expect(verification).toMatchObject({ email: 'ada@example.com', result: 'safe' });

    // 5. Create audience, upsert contact, tag, and score
    const audience = (await execAction(createAudienceAction, { name: 'Activepieces Leads' })) as { id: string };
    const contact = (await execAction(upsertContactAction, {
      email: submittedEmail,
      first_name: 'Ada',
      audiences: [audience.id],
    })) as { id: string; created: boolean };
    expect(contact.created).toBe(true);

    const tagged = await execAction(addContactTagsAction, { contact: contact.id, tags: ['lead', 'newsletter'] });
    expect(tagged).toMatchObject({ tags: ['lead', 'newsletter'] });

    const scored = await execAction(updateContactScoreAction, { contact: contact.id, operation: 'add', value: 25 });
    expect(scored).toMatchObject({ score: 25, previous_score: 0 });

    // 6. Create & publish welcome template, then send email
    const tpl = (await execAction(createTemplateAction, {
      name: 'Welcome',
      alias: 'welcome-lead',
      subject: 'Welcome, {{first_name}}!',
      html: '<p>Hello {{first_name}}</p>',
      editor: 'html',
    })) as { id: string };
    const published = await execAction(publishTemplateAction, { template_id: tpl.id });
    expect(published).toMatchObject({ published_at: '2026-10-01T12:00:00Z' });

    const sent = await execAction(sendEmailAction, {
      to: [submittedEmail],
      from_name: 'Acme',
      from_email: 'hello@acme.com',
      content_type: 'html',
      template: 'welcome-lead',
      variables: { first_name: 'Ada' },
    });
    expect(sent).toMatchObject({ status: 201, body: { status: 'accepted' } });

    // 7. Track custom event & trigger automation
    await execAction(trackEventAction, {
      event_scope: 'custom',
      event_name: 'lead.welcomed',
      email: submittedEmail,
      properties: { source: 'activepieces' },
    });
    expect(state.events.some((e) => e.type === 'c:lead.welcomed' && e.email === 'ada@example.com')).toBe(true);

    await execAction(triggerAutomationAction, {
      automation_id: 'aut_onboarding',
      payload: { email: submittedEmail },
    });
    expect(state.automationRuns).toEqual([{ automationId: 'aut_onboarding', payload: { email: 'ada@example.com' } }]);

    // 8. Disable trigger — webhook removed from server
    await formSubmittedTrigger.onDisable({
      auth,
      store,
      webhookUrl: 'https://ap.example.com/webhooks/lead-capture',
      propsValue: { form_id: 'frm_signup' },
    } as never);
    expect(state.webhooks.size).toBe(0);
  });

  test('Workflow 2: Inbound Email Received → Get Email Body → Remove Tag (DELETE w/ JSON body) → Disable trigger', async () => {
    state.emails.set('em_inbound_1', {
      id: 'em_inbound_1',
      from: 'ada@example.com',
      to: ['support@inbound.acme.com'],
      subject: 'Need help',
      text: 'Please cancel my trial',
      html: '<p>Please cancel my trial</p>',
      status: 'received',
    });

    const store = createMemoryStore();
    await inboundEmailReceivedTrigger.onEnable({
      auth,
      store,
      webhookUrl: 'https://ap.example.com/webhooks/inbound',
      propsValue: {},
    } as never);
    const registered = Array.from(state.webhooks.values())[0];

    const payload = [{ event_id: 'evt_in_1', type: 'email.received', data: { object: { id: 'em_inbound_1', from: 'ada@example.com' } } }];
    const rawBody = JSON.stringify(payload);
    const headers = signWebhookDelivery(rawBody, registered.secret, Math.floor(Date.now() / 1000));

    const emitted = await inboundEmailReceivedTrigger.run({
      auth,
      store,
      propsValue: {},
      payload: { body: payload, rawBody: Buffer.from(rawBody, 'utf8'), headers, queryParams: {} },
    } as never);
    expect(emitted).toHaveLength(1);

    const emailBody = await execAction(getEmailBodyAction, { email_id: 'em_inbound_1' });
    expect(emailBody).toEqual({ text: 'Please cancel my trial', html: '<p>Please cancel my trial</p>' });

    const untagged = await execAction(removeContactTagsAction, { contact: 'ada@example.com', tags: ['lead'] });
    expect(untagged).toMatchObject({ tags: ['newsletter'] });

    await inboundEmailReceivedTrigger.onDisable({
      auth,
      store,
      webhookUrl: 'https://ap.example.com/webhooks/inbound',
      propsValue: {},
    } as never);
    expect(state.webhooks.size).toBe(0);
  });

  test('Workflow 3: Universal Watch Event trigger → Commerce Cart & Order → Campaign Launch → Exit Automation', async () => {
    const store = createMemoryStore();
    await watchEventTrigger.onEnable({
      auth,
      store,
      webhookUrl: 'https://ap.example.com/webhooks/commerce',
      propsValue: { all_events: false, events: ['order.placed'], custom_events: 'c:vip.upgraded' },
    } as never);
    const registered = Array.from(state.webhooks.values())[0];
    expect(registered.events).toEqual(['order.placed', 'c:vip.upgraded']);

    await execAction(upsertCartAction, { id: 'cart_100', email: 'ada@example.com', total: 149, currency: 'USD' });
    const order = await execAction(createOrderAction, { id: 'ord_100', email: 'ada@example.com', total: 149, currency: 'USD', cart_id: 'cart_100' });
    expect(order).toMatchObject({ id: 'ord_100', total: 149 });

    const webhookBatch = [{ event_id: 'evt_ord_1', type: 'order.placed', data: { object: { id: 'ord_100', total: 149 } } }];
    const rawBody = JSON.stringify(webhookBatch);
    const headers = signWebhookDelivery(rawBody, registered.secret, Math.floor(Date.now() / 1000));
    const events = await watchEventTrigger.run({
      auth,
      store,
      propsValue: { all_events: false, events: ['order.placed'], custom_events: 'c:vip.upgraded' },
      payload: { body: webhookBatch, rawBody: Buffer.from(rawBody, 'utf8'), headers, queryParams: {} },
    } as never);
    expect(events).toHaveLength(1);

    const exited = await execAction(exitAutomationAction, { automation_id: 'aut_abandoned_cart', email: 'ada@example.com', unsubscribe: true });
    expect(exited).toMatchObject({ unsubscribed: true });

    const campaign = (await execAction(createCampaignAction, { name: 'VIP Thank You', subject: 'Thank you!' })) as { id: string };
    const launched = await execAction(sendCampaignAction, { campaign_id: campaign.id });
    expect(launched).toMatchObject({ status: 'sending' });

    await watchEventTrigger.onDisable({
      auth,
      store,
      webhookUrl: 'https://ap.example.com/webhooks/commerce',
      propsValue: { all_events: false, events: ['order.placed'], custom_events: 'c:vip.upgraded' },
    } as never);
    expect(state.webhooks.size).toBe(0);
    expect(Object.keys(emailit.actions())).toHaveLength(67);
    expect(Object.keys(emailit.triggers())).toHaveLength(11);
  });
});
