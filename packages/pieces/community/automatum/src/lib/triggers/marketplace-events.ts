import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { HttpMethod } from '@activepieces/pieces-common';
import { createTrigger, DEDUPE_KEY_PROPERTY, Store, TriggerStrategy } from '@activepieces/pieces-framework';
import { automatumAuth } from '../auth';
import { AutomatumApiError, automatumRequest, listAll, PATHS } from '../common';

const STORE_KEY = 'automatum_webhook';
// Late retries (after the platform's 30-second dedupe window) are caught by a fixed set of
// slots, one event ID per slot, so the store stays small and events never overwrite a shared list.
const SEEN_SLOTS = 256;
const seenSlotKey = (eventId: string) =>
  `automatum_seen_${parseInt(createHash('sha256').update(eventId).digest('hex').slice(0, 8), 16) % SEEN_SLOTS}`;

/** True the first time this event ID is seen in its slot. */
async function claimEvent(store: Store, eventId: string): Promise<boolean> {
  const key = seenSlotKey(eventId);
  if ((await store.get<string>(key)) === eventId) return false;
  await store.put(key, eventId);
  return true;
}

type StoredWebhook = { id: string; secret: string };

/** True when `signature` is `sha256=<hex HMAC-SHA256 of body with secret>`. */
export function isValidSignature(body: string, secret: string, signature: string | undefined): boolean {
  if (!signature) return false;
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`);
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

function rawBodyOf(payload: { body: unknown; rawBody?: unknown }): string {
  const raw = payload.rawBody;
  if (typeof raw === 'string') return raw;
  if (raw instanceof Buffer) return raw.toString('utf8');
  return JSON.stringify(payload.body);
}

type EventConfig = {
  name: string;
  displayName: string;
  description: string;
  aiDescription: string;
  eventType: string;
  samplePath?: string;
};

function marketplaceTrigger(config: EventConfig) {
  const sample = {
    id: 'evt_sample',
    type: config.eventType,
    created: '2026-12-09T10:00:00.000Z',
    organizationId: 'org_sample',
    data: { id: 'sample_id' },
  };

  return createTrigger({
    auth: automatumAuth,
    name: config.name,
    classification: 'READ',
    displayName: config.displayName,
    description: config.description,
    aiMetadata: { description: config.aiDescription },
    props: {},
    sampleData: sample,
    type: TriggerStrategy.WEBHOOK,
    async onEnable(context) {
      const secret = randomBytes(32).toString('hex');
      const webhook = await automatumRequest<{ id: string }>(context.auth, HttpMethod.POST, PATHS.webhooks, {
        name: `Workflow trigger: ${config.eventType}`,
        url: context.webhookUrl,
        events: [config.eventType],
        secret,
      });
      try {
        await context.store.put<StoredWebhook>(STORE_KEY, { id: webhook.id, secret });
      } catch (error) {
        // Without the saved ID the webhook could never be removed, so remove it now.
        await automatumRequest(context.auth, HttpMethod.DELETE, `${PATHS.webhooks}/${webhook.id}`).catch(
          () => undefined,
        );
        throw error;
      }
    },
    async onDisable(context) {
      const stored = await context.store.get<StoredWebhook>(STORE_KEY);
      if (!stored) return;
      try {
        await automatumRequest(context.auth, HttpMethod.DELETE, `${PATHS.webhooks}/${stored.id}`);
      } catch (error) {
        // Already deleted in Automatum: nothing left to remove there.
        if (!(error instanceof AutomatumApiError && error.status === 404)) throw error;
      }
      await context.store.delete(STORE_KEY);
    },
    async run(context) {
      const stored = await context.store.get<StoredWebhook>(STORE_KEY);
      const headers = context.payload.headers as Record<string, string | undefined>;
      // Only Automatum, signing with this webhook's secret, can start the flow.
      if (!stored || !isValidSignature(rawBodyOf(context.payload), stored.secret, headers['x-automatum-signature'])) {
        return [];
      }
      const body = context.payload.body as { id?: string; type?: string };
      if (body?.type && body.type !== config.eventType) return [];
      if (!body?.id) return [body];
      if (!(await claimEvent(context.store, body.id))) return [];
      // The platform drops a second delivery of the same key within 30 seconds, atomically.
      return [{ ...body, [DEDUPE_KEY_PROPERTY]: `automatum:${body.id}` }];
    },
    async test(context) {
      if (!config.samplePath) return [sample];
      const records = await listAll(context.auth, config.samplePath, 3);
      return records.map((record) => ({
        id: record['id'],
        type: config.eventType,
        created: record['updatedAt'] ?? record['createdAt'],
        organizationId: record['organizationId'],
        data: record,
      }));
    },
  });
}

export const newSubscription = marketplaceTrigger({
  name: 'new_subscription',
  displayName: 'New Marketplace Subscription',
  description: 'Triggers when a buyer subscribes to your product on a cloud marketplace.',
  aiDescription:
    'Fires when a buyer subscribes to a product on AWS, Azure or Google Cloud Marketplace (Automatum event entitlement.created). The payload holds the new subscription under data.',
  eventType: 'entitlement.created',
  samplePath: PATHS.entitlements,
});

export const updatedSubscription = marketplaceTrigger({
  name: 'updated_subscription',
  displayName: 'Updated Marketplace Subscription',
  description: 'Triggers when a marketplace subscription changes, for example a renewal or plan change.',
  aiDescription:
    'Fires when an existing marketplace subscription changes, such as a renewal, plan or quantity change (event entitlement.updated). Use New Marketplace Subscription for first-time purchases.',
  eventType: 'entitlement.updated',
  samplePath: PATHS.entitlements,
});

export const cancelledSubscription = marketplaceTrigger({
  name: 'cancelled_subscription',
  displayName: 'Cancelled Marketplace Subscription',
  description: 'Triggers when a marketplace subscription is cancelled.',
  aiDescription:
    'Fires when a buyer cancels or the marketplace ends a subscription (event entitlement.cancelled). Use it for churn alerts and offboarding.',
  eventType: 'entitlement.cancelled',
  samplePath: PATHS.entitlements,
});

export const newPrivateOffer = marketplaceTrigger({
  name: 'new_private_offer',
  displayName: 'New Private Offer',
  description: 'Triggers when a private offer is created.',
  aiDescription:
    'Fires when a private offer is created in Automatum (event private_offer.created). The payload holds the offer under data.',
  eventType: 'private_offer.created',
  samplePath: PATHS.privateOffers,
});

export const failedMeteringEvent = marketplaceTrigger({
  name: 'failed_metering_event',
  displayName: 'Failed Metering Event',
  description: 'Triggers when the cloud marketplace rejects a usage (metering) record.',
  aiDescription:
    'Fires when a cloud marketplace rejects a usage (metering) record (event metering.failed). Use it to alert on billing that did not go through.',
  eventType: 'metering.failed',
});
