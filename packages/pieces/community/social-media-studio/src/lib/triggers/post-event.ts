import {
  createTrigger,
  Property,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { createHmac, timingSafeEqual } from 'crypto';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const postEvent = createTrigger({
  auth: socialMediaStudioAuth,
  name: 'post_event',
  classification: 'READ',
  displayName: 'Post Event',
  description:
    'Triggers when a post is published, fails, is scheduled or is created.',
  aiMetadata: {
    description:
      'Fires once per post event in Social media studio (published, failed, scheduled or created), for the events chosen. The payload names the event and carries the post.',
  },
  type: TriggerStrategy.WEBHOOK,
  props: {
    events: Property.StaticMultiSelectDropdown({
      displayName: 'Events',
      description: 'The post events that start the flow.',
      required: true,
      defaultValue: ['post.published', 'post.failed'],
      options: {
        options: [
          { label: 'Post published', value: 'post.published' },
          { label: 'Post failed', value: 'post.failed' },
          { label: 'Post scheduled', value: 'post.scheduled' },
          { label: 'Post created', value: 'post.created' },
        ],
      },
    }),
  },
  sampleData: {
    event: 'post.published',
    category: 'post',
    timestamp: '2026-12-20T09:00:12.000Z',
    data: {
      id: '5b0f3c1e-8a2d-4f6b-9c7e-1d2a3b4c5d6e',
      socialMedia: 'INSTAGRAM',
      postStatus: 'POSTED',
      shareUrl: 'https://www.instagram.com/p/AbCdEfGhIjK/',
      scheduledAt: '2026-12-20T09:00:00.000Z',
    },
  },
  async onEnable(context) {
    const response = await httpClient.sendRequest<{
      id: string;
      secret?: string;
    }>({
      method: HttpMethod.POST,
      url: `${socialMediaStudioClient.baseUrl}/v1/webhooks/subscriptions`,
      headers: { 'X-API-Key': context.auth.secret_text },
      body: {
        url: context.webhookUrl,
        events: context.propsValue.events,
        categories: ['post'],
        description: 'Activepieces',
      },
    });
    await context.store.put<StoredSubscription>(STORE_KEY, {
      id: response.body.id,
      secret: response.body.secret ?? null,
    });
  },
  async onDisable(context) {
    const stored = await context.store.get<StoredSubscription>(STORE_KEY);
    if (stored?.id) {
      await httpClient
        .sendRequest({
          method: HttpMethod.DELETE,
          url: `${socialMediaStudioClient.baseUrl}/v1/webhooks/subscriptions/${stored.id}`,
          headers: { 'X-API-Key': context.auth.secret_text },
        })
        .catch(() => undefined);
    }
    await context.store.delete(STORE_KEY);
  },
  async run(context) {
    const stored = await context.store.get<StoredSubscription>(STORE_KEY);
    const body = context.payload.body;
    const signature = context.payload.headers['x-webhook-signature'];
    const raw =
      typeof context.payload.rawBody === 'string'
        ? context.payload.rawBody
        : JSON.stringify(body);
    if (
      stored?.secret &&
      !signatureMatches({ secret: stored.secret, raw, signature })
    ) {
      return [];
    }
    const event =
      isRecord(body) && typeof body['event'] === 'string'
        ? body['event']
        : undefined;
    if (!event || !context.propsValue.events.includes(event)) {
      return [];
    }
    return [body];
  },
});

function signatureMatches({
  secret,
  raw,
  signature,
}: {
  secret: string;
  raw: string;
  signature: string | undefined;
}): boolean {
  if (!signature) {
    return false;
  }
  const expected = Buffer.from(
    createHmac('sha256', secret).update(raw).digest('hex'),
  );
  const provided = Buffer.from(signature.replace(/^sha256=/, ''));
  return (
    expected.length === provided.length && timingSafeEqual(expected, provided)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const STORE_KEY = 'social_media_studio_webhook';

type StoredSubscription = { id: string; secret: string | null };
