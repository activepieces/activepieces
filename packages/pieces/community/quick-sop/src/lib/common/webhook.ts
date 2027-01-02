import { createHmac, timingSafeEqual } from 'crypto';
import { HttpMethod } from '@activepieces/pieces-common';
import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { Page, QuickSopAuth, quickSopClient } from './client';

function createWebhookTrigger({ name, event, displayName, description, aiDescription, sampleData, enrich }: WebhookTriggerParams) {
  const storeKey = `quick_sop_webhook_${name}`;
  return createTrigger({
    auth: quickSopAuth,
    name,
    displayName,
    description,
    type: TriggerStrategy.WEBHOOK,
    classification: 'READ',
    aiMetadata: { description: aiDescription },
    props: {},
    sampleData,
    async onEnable(context) {
      const hook = await quickSopClient.request<StoredHook>({
        auth: context.auth,
        method: HttpMethod.POST,
        path: '/v1/webhooks',
        body: { url: context.webhookUrl, events: [event] },
      });
      await context.store.put<StoredHook>(storeKey, { id: hook.id, secret: hook.secret });
    },
    async onDisable(context) {
      const hook = await context.store.get<StoredHook>(storeKey);
      if (hook?.id) {
        await quickSopClient
          .request({ auth: context.auth, method: HttpMethod.DELETE, path: `/v1/webhooks/${encodeURIComponent(hook.id)}` })
          .catch(() => undefined);
      }
      await context.store.delete(storeKey);
    },
    async run(context) {
      const hook = await context.store.get<StoredHook>(storeKey);
      const signature = headerValue({ headers: context.payload.headers, name: 'quick-sop-signature' });
      const rawBody = rawBodyOf({ rawBody: context.payload.rawBody, body: context.payload.body });
      if (!hook?.secret || !verifySignature({ secret: hook.secret, body: rawBody, header: signature })) {
        return [];
      }
      const delivery = parseDelivery({ body: context.payload.body });
      if (delivery === null || delivery.type !== event) {
        return [];
      }
      const extra = enrich ? await enrich({ auth: context.auth, data: delivery.data }).catch(() => null) : null;
      return [
        flatten({
          record: {
            eventId: delivery.id,
            event: delivery.type,
            workspaceId: delivery.workspaceId,
            createdAt: delivery.createdAt,
            ...delivery.data,
            ...(extra ?? {}),
          },
        }),
      ];
    },
  });
}

function verifySignature({ secret, body, header, nowS = Math.floor(Date.now() / 1000) }: VerifyParams): boolean {
  if (!header) {
    return false;
  }
  const parts = new Map(
    header.split(',').map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  const t = Number(parts.get('t'));
  const v1 = parts.get('v1');
  if (!Number.isFinite(t) || Math.abs(nowS - t) > SIGNATURE_TOLERANCE_S || !v1) {
    return false;
  }
  const want = Buffer.from(createHmac('sha256', secret).update(`${t}.${body}`).digest('hex'));
  const got = Buffer.from(v1);
  return want.length === got.length && timingSafeEqual(want, got);
}

async function findCheckSheet({ auth, data }: EnrichParams): Promise<Record<string, unknown> | null> {
  const runId = data['runId'];
  if (typeof runId !== 'string') {
    return null;
  }
  const page = await quickSopClient.request<Page<Record<string, unknown>>>({
    auth,
    method: HttpMethod.GET,
    path: '/v1/check-sheets',
    query: { limit: 100 },
  });
  return page.data.find((r) => r['id'] === runId) ?? null;
}

async function findCorrectiveAction({ auth, data }: EnrichParams): Promise<Record<string, unknown> | null> {
  const actionId = data['actionId'];
  if (typeof actionId !== 'string') {
    return null;
  }
  const page = await quickSopClient.request<Page<Record<string, unknown>>>({
    auth,
    method: HttpMethod.GET,
    path: '/v1/actions',
    query: { status: 'all', limit: 100 },
  });
  return page.data.find((r) => r['id'] === actionId) ?? null;
}

function rawBodyOf({ rawBody, body }: { rawBody: unknown; body: unknown }): string {
  if (typeof rawBody === 'string') {
    return rawBody;
  }
  if (Buffer.isBuffer(rawBody)) {
    return rawBody.toString('utf8');
  }
  return JSON.stringify(body);
}

function headerValue({ headers, name }: { headers: Record<string, string>; name: string }): string | undefined {
  const key = Object.keys(headers ?? {}).find((k) => k.toLowerCase() === name);
  return key ? headers[key] : undefined;
}

function parseDelivery({ body }: { body: unknown }): Delivery | null {
  if (!isRecord(body) || typeof body['type'] !== 'string') {
    return null;
  }
  return {
    id: typeof body['id'] === 'string' ? body['id'] : undefined,
    type: body['type'],
    workspaceId: typeof body['workspaceId'] === 'string' ? body['workspaceId'] : undefined,
    createdAt: typeof body['createdAt'] === 'string' ? body['createdAt'] : undefined,
    data: isRecord(body['data']) ? body['data'] : {},
  };
}

function flatten({ record }: { record: Record<string, unknown> }): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).map(([k, v]) => [k, Array.isArray(v) ? v.map(String).join('; ') : v]),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const SIGNATURE_TOLERANCE_S = 300;

export const quickSopWebhook = { createWebhookTrigger, verifySignature, findCheckSheet, findCorrectiveAction };
type StoredHook = { id: string; secret: string };
type Delivery = {
  id: string | undefined;
  type: string;
  workspaceId: string | undefined;
  createdAt: string | undefined;
  data: Record<string, unknown>;
};
type EnrichParams = { auth: QuickSopAuth; data: Record<string, unknown> };
type VerifyParams = { secret: string; body: string; header: string | undefined; nowS?: number };
type WebhookTriggerParams = {
  name: string;
  event: string;
  displayName: string;
  description: string;
  aiDescription: string;
  sampleData: Record<string, unknown>;
  enrich?: (params: EnrichParams) => Promise<Record<string, unknown> | null>;
};
