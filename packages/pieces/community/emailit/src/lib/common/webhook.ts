import crypto from 'node:crypto';
import { HttpMethod } from '@activepieces/pieces-common';
import {
  createTrigger,
  InputPropertyMap,
  MarkdownVariant,
  OutputSchema,
  Property,
  StaticPropsValue,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { EmailitApiError, EmailitAuthInput, emailitClient } from './client';

export const EMAILIT_SIGNATURE_HEADER = 'x-emailit-signature';
export const EMAILIT_TIMESTAMP_HEADER = 'x-emailit-timestamp';
export const WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS = 300;
export const WEBHOOK_STORE_KEY = 'emailit_webhook_registration';

export interface StoredEmailitWebhook {
  webhookId: string;
  secret: string;
  name: string;
}

export interface EmailitWebhookEnvelope<
  TObject extends Record<string, unknown> = Record<string, unknown>,
> {
  event_id: string;
  type: string;
  object?: TObject;
  data?: {
    object?: TObject;
  };
}

export function buildWebhookName(triggerName: string, webhookUrl: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(webhookUrl)
    .digest('hex')
    .slice(0, 10);
  return `Activepieces - ${triggerName} (${digest})`;
}

export function getHeaderCaseInsensitive(
  headers: Record<string, string | string[] | undefined> | undefined,
  headerName: string,
): string | undefined {
  if (!headers) {
    return undefined;
  }
  const target = headerName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== target) {
      continue;
    }
    if (Array.isArray(value)) {
      return value[0];
    }
    return value;
  }
  return undefined;
}

export function extractRawBody(rawBody: unknown, parsedBody?: unknown): Buffer | null {
  if (Buffer.isBuffer(rawBody)) {
    return rawBody;
  }
  if (typeof rawBody === 'string') {
    return Buffer.from(rawBody, 'utf8');
  }
  if (rawBody instanceof Uint8Array) {
    return Buffer.from(rawBody);
  }
  if (parsedBody !== undefined && parsedBody !== null) {
    const serialized = typeof parsedBody === 'string' ? parsedBody : JSON.stringify(parsedBody);
    return Buffer.from(serialized, 'utf8');
  }
  return null;
}

/**
 * Verifies an incoming Emailit webhook request using HMAC-SHA256.
 *
 * Emailit signs `${timestamp}.${rawBody}` with the webhook's full signing secret
 * (including the `whsec_` prefix) and sends lowercase hex in `X-Emailit-Signature`
 * alongside Unix seconds in `X-Emailit-Timestamp`.
 */
export function verifyEmailitWebhookSignature({
  rawBody,
  headers,
  secret,
  toleranceSeconds = WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS,
  nowSeconds = Math.floor(Date.now() / 1000),
}: {
  rawBody: Buffer | string | Uint8Array | null;
  headers: Record<string, string | string[] | undefined> | undefined;
  secret: string;
  toleranceSeconds?: number;
  nowSeconds?: number;
}): boolean {
  if (!secret || !rawBody) {
    return false;
  }

  const signature = getHeaderCaseInsensitive(headers, EMAILIT_SIGNATURE_HEADER)?.trim();
  const timestamp = getHeaderCaseInsensitive(headers, EMAILIT_TIMESTAMP_HEADER)?.trim();

  if (!signature || !timestamp || !/^\d+$/.test(timestamp)) {
    return false;
  }

  const timestampSeconds = Number(timestamp);
  if (!Number.isFinite(timestampSeconds) || Math.abs(nowSeconds - timestampSeconds) > toleranceSeconds) {
    return false;
  }

  const bodyBuffer = Buffer.isBuffer(rawBody)
    ? rawBody
    : typeof rawBody === 'string'
      ? Buffer.from(rawBody, 'utf8')
      : Buffer.from(rawBody);

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.`)
    .update(bodyBuffer)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(signature.toLowerCase(), 'utf8');

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export function getEventObject(event: EmailitWebhookEnvelope): Record<string, unknown> {
  if (emailitClient.isRecord(event.data?.object)) {
    return event.data.object;
  }
  if (emailitClient.isRecord(event.object)) {
    return event.object;
  }
  return {};
}

export function normalizeEventEnvelope(event: EmailitWebhookEnvelope): EmailitWebhookEnvelope {
  const resource = getEventObject(event);
  return {
    ...event,
    object: resource,
    data: {
      ...(event.data ?? {}),
      object: resource,
    },
  };
}

/**
 * Parses an Emailit webhook delivery body into individual event envelopes.
 * Emailit delivers a JSON array of 1..100 events per POST request.
 */
export function parseWebhookEvents(body: unknown): EmailitWebhookEnvelope[] {
  let parsed: unknown = body;

  if (typeof body === 'string') {
    try {
      parsed = JSON.parse(body);
    } catch {
      return [];
    }
  } else if (Buffer.isBuffer(body)) {
    try {
      parsed = JSON.parse(body.toString('utf8'));
    } catch {
      return [];
    }
  }

  const items = Array.isArray(parsed)
    ? parsed
    : emailitClient.isRecord(parsed)
      ? [parsed]
      : [];

  return items
    .filter(
      (item): item is EmailitWebhookEnvelope =>
        emailitClient.isRecord(item) && typeof item['type'] === 'string',
    )
    .map(normalizeEventEnvelope);
}

function readWebhookRegistration(body: unknown, fallbackName: string): StoredEmailitWebhook | null {
  if (!emailitClient.isRecord(body)) {
    return null;
  }
  const id = typeof body['id'] === 'string' ? body['id'].trim() : '';
  const secret = typeof body['secret'] === 'string' ? body['secret'].trim() : '';
  if (!id || !secret) {
    return null;
  }
  const name = typeof body['name'] === 'string' && body['name'].trim() !== '' ? body['name'] : fallbackName;
  return { webhookId: id, secret, name };
}

export async function registerEmailitWebhook({
  auth,
  triggerName,
  webhookUrl,
  events,
  allEvents = false,
}: {
  auth: EmailitAuthInput;
  triggerName: string;
  webhookUrl: string;
  events: string[];
  allEvents?: boolean;
}): Promise<StoredEmailitWebhook> {
  const name = buildWebhookName(triggerName, webhookUrl);

  try {
    const created = await emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/webhooks',
      body: {
        name,
        url: webhookUrl,
        all_events: allEvents,
        enabled: true,
        events: allEvents ? [] : events,
      },
      redactBody: true,
    });

    const registration = readWebhookRegistration(created, name);
    if (!registration) {
      throw new Error(
        'Emailit webhook registration succeeded without returning a webhook ID and signing secret.',
      );
    }

    return registration;
  } catch (error) {
    if (error instanceof EmailitApiError && error.status === 409 && emailitClient.isRecord(error.responseBody)) {
      const existing = error.responseBody['existing'];
      const existingId = emailitClient.isRecord(existing) && typeof existing['id'] === 'string'
        ? existing['id'].trim()
        : '';

      if (existingId) {
        const segment = emailitClient.seg({ value: existingId, label: 'Webhook ID' });
        await emailitClient.request({
          auth,
          method: HttpMethod.POST,
          path: `/webhooks/${segment}`,
          body: {
            url: webhookUrl,
            all_events: allEvents,
            enabled: true,
            events: allEvents ? [] : events,
          },
          redactBody: true,
        });

        const loaded = await emailitClient.request({
          auth,
          method: HttpMethod.GET,
          path: `/webhooks/${segment}`,
        });

        const registration = readWebhookRegistration(loaded, name);
        if (registration) {
          return registration;
        }
      }
    }
    throw error;
  }
}

export async function unregisterEmailitWebhook({
  auth,
  webhookId,
}: {
  auth: EmailitAuthInput;
  webhookId: string;
}): Promise<void> {
  try {
    await emailitClient.request({
      auth,
      method: HttpMethod.DELETE,
      path: `/webhooks/${emailitClient.seg({ value: webhookId, label: 'Webhook ID' })}`,
    });
  } catch (error) {
    if (emailitClient.statusOf(error) !== 404) {
      throw error;
    }
  }
}

export interface EmailitWebhookSubscription {
  events: string[];
  allEvents?: boolean;
}

export interface EmailitWebhookTriggerConfig<
  TProps extends InputPropertyMap = Record<string, never>,
> {
  name: string;
  displayName: string;
  description: string;
  aiDescription: string;
  outputSchema: OutputSchema;
  events: string[];
  resolveSubscription?: (
    propsValue: StaticPropsValue<TProps>,
  ) => EmailitWebhookSubscription;
  props?: TProps;
  filterEvent?: (
    event: EmailitWebhookEnvelope,
    propsValue: StaticPropsValue<TProps>,
  ) => boolean;
  sampleData: EmailitWebhookEnvelope;
}

export function createEmailitWebhookTrigger<
  TProps extends InputPropertyMap = Record<string, never>,
>(config: EmailitWebhookTriggerConfig<TProps>) {
  const props = {
    webhookInfo: Property.MarkDown({
      value:
        'Activepieces automatically registers and verifies an Emailit webhook when this flow is enabled, and removes it when disabled. Requires a **Full Access** Emailit API key.',
      variant: MarkdownVariant.INFO,
    }),
    ...(config.props ?? ({} as TProps)),
  };

  return createTrigger({
    auth: emailitAuth,
    name: config.name,
    displayName: config.displayName,
    description: config.description,
    classification: 'READ',
    aiMetadata: {
      description: config.aiDescription,
    },
    outputSchema: config.outputSchema,
    type: TriggerStrategy.WEBHOOK,
    props,
    sampleData: config.sampleData,
    async onEnable(context) {
      const subscription = config.resolveSubscription
        ? config.resolveSubscription(
            context.propsValue as unknown as StaticPropsValue<TProps>,
          )
        : { events: config.events, allEvents: false };

      const registration = await registerEmailitWebhook({
        auth: context.auth,
        triggerName: config.name,
        webhookUrl: context.webhookUrl,
        events: subscription.events,
        allEvents: subscription.allEvents === true,
      });

      await context.store.put<StoredEmailitWebhook>(WEBHOOK_STORE_KEY, registration);
    },
    async onDisable(context) {
      const registration = await context.store.get<StoredEmailitWebhook>(WEBHOOK_STORE_KEY);

      if (registration?.webhookId) {
        await unregisterEmailitWebhook({
          auth: context.auth,
          webhookId: registration.webhookId,
        });
      }

      await context.store.delete(WEBHOOK_STORE_KEY);
    },
    async run(context) {
      const registration = await context.store.get<StoredEmailitWebhook>(WEBHOOK_STORE_KEY);

      if (!registration?.secret) {
        return [];
      }

      const rawBody = extractRawBody(context.payload.rawBody, context.payload.body);

      const isValid = verifyEmailitWebhookSignature({
        rawBody,
        headers: context.payload.headers,
        secret: registration.secret,
      });

      if (!isValid) {
        return [];
      }

      const typedProps = context.propsValue as unknown as StaticPropsValue<TProps>;
      const subscription = config.resolveSubscription
        ? config.resolveSubscription(typedProps)
        : { events: config.events, allEvents: false };
      const allowedTypes = subscription.allEvents ? null : new Set(subscription.events);
      const events = parseWebhookEvents(context.payload.body);

      return events.filter((event) => {
        if (allowedTypes && !allowedTypes.has(event.type)) {
          return false;
        }
        if (config.filterEvent) {
          return config.filterEvent(event, typedProps);
        }
        return true;
      });
    },
  });
}
