import { createHmac, timingSafeEqual } from 'crypto';
import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { argorantAuth } from '../auth';
import { argorantRequest } from '../common/client';
import { argorantProps } from '../common/props';
import { SAMPLES } from './samples';

const STORE_KEY = 'argorant_webhook';

type WebhookInfo = { webhookId: number | string; secret?: string };
type CreateWebhookResponse = { id: number | string; secret?: string; existing?: boolean };

export function verifySignature({
  secret,
  rawBody,
  signature,
}: {
  secret: string | undefined;
  rawBody: unknown;
  signature: string | undefined;
}): boolean {
  if (!secret) {
    return true;
  }
  let raw: Buffer | undefined;
  if (typeof rawBody === 'string') {
    raw = Buffer.from(rawBody, 'utf8');
  } else if (Buffer.isBuffer(rawBody)) {
    raw = rawBody;
  }
  if (!raw) {
    // The raw body is not available on this platform version, so the signature cannot be checked.
    return true;
  }
  if (!signature) {
    return false;
  }
  const expected = 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.trim());
  return a.length === b.length && timingSafeEqual(a, b);
}

function header(headers: Record<string, string> | undefined, name: string): string | undefined {
  if (!headers) {
    return undefined;
  }
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
  return key ? headers[key] : undefined;
}

export function argorantWebhookTrigger({
  name,
  displayName,
  description,
  event,
  campaignFilter,
}: {
  name: string;
  displayName: string;
  description: string;
  event: string;
  campaignFilter: boolean;
}) {
  return createTrigger({
    auth: argorantAuth,
    name,
    displayName,
    description: `${description} Needs webhooks on your Argorant plan.`,
    props: campaignFilter
      ? {
          campaign_id: argorantProps.campaignDropdown({
            required: false,
            description: 'Only start the flow for this campaign. Leave empty for all campaigns.',
          }),
        }
      : {},
    type: TriggerStrategy.WEBHOOK,
    sampleData: SAMPLES[event],
    async onEnable(context) {
      const res = await argorantRequest<CreateWebhookResponse>({
        apiKey: context.auth.secret_text,
        method: HttpMethod.POST,
        path: '/webhooks',
        body: { url: context.webhookUrl, events: [event] },
      });
      if (res.id === undefined || res.id === null) {
        throw new Error('Argorant did not return a webhook id, so the webhook could not be tracked.');
      }
      await context.store.put<WebhookInfo>(STORE_KEY, { webhookId: res.id, secret: res.secret });
    },
    async onDisable(context) {
      const info = await context.store.get<WebhookInfo>(STORE_KEY);
      if (!info) {
        return;
      }
      try {
        await argorantRequest({
          apiKey: context.auth.secret_text,
          method: HttpMethod.DELETE,
          path: `/webhooks/${encodeURIComponent(String(info.webhookId))}`,
        });
      } finally {
        await context.store.delete(STORE_KEY);
      }
    },
    async run(context) {
      const body = context.payload.body as Record<string, unknown> | null;
      if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        return [];
      }
      if (body['event'] !== undefined && body['event'] !== event) {
        return [];
      }
      const info = await context.store.get<WebhookInfo>(STORE_KEY);
      const ok = verifySignature({
        secret: info?.secret,
        rawBody: (context.payload as { rawBody?: unknown }).rawBody,
        signature: header(context.payload.headers, 'x-argorant-signature'),
      });
      if (!ok) {
        return [];
      }
      const wanted = (context.propsValue as { campaign_id?: string }).campaign_id;
      const data = body['data'] as Record<string, unknown> | undefined;
      if (wanted && data && data['campaign_id'] !== undefined && data['campaign_id'] !== wanted) {
        return [];
      }
      return [body];
    },
  });
}
