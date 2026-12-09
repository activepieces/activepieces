import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { HttpMethod } from '@activepieces/pieces-common';
import { createTrigger, DEDUPE_KEY_PROPERTY, TriggerStrategy } from '@activepieces/pieces-framework';
import { automatumAuth } from '../auth';
import { AutomatumApiError, automatumRequest, listAll, PATHS } from '../common';

const STORE_KEY = 'automatum_webhook';
const timeOf = (record: Record<string, unknown>) =>
  Date.parse(String(record['updatedAt'] ?? record['createdAt'] ?? '')) || 0;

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
  /** The webhook `data` for this event, built from a REST record (same fields as live events). */
  toData: (record: Record<string, unknown>) => Record<string, unknown>;
  sampleData: Record<string, unknown>;
};

const pick = (record: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(keys.map((key) => [key, record[key] ?? null]));

// Same fields as the backend's entitlementWebhookPayload.
const entitlementData = (record: Record<string, unknown>) => {
  const details = (record['details'] ?? {}) as { aws?: { agreementId?: string; offerId?: string } };
  return {
    ...pick(record, ['id', 'customerId', 'listingId', 'licenseArn', 'details']),
    agreementId: details.aws?.agreementId ?? null,
    offerId: details.aws?.offerId ?? null,
  };
};
const ENTITLEMENT_SAMPLE = {
  id: 'ent_sample',
  customerId: 'cust_sample',
  listingId: 'listing_sample',
  licenseArn: null,
  agreementId: 'agmt-sample',
  offerId: 'offer-sample',
  details: { subscriptionStatus: 'subscribed' },
};

function marketplaceTrigger(config: EventConfig) {
  const sample = {
    id: 'evt_sample',
    type: config.eventType,
    created: '2026-12-09T10:00:00.000Z',
    organizationId: 'org_sample',
    data: config.sampleData,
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
      // A second enable without a disable (for example after a crash) must not leave
      // the first webhook sending to this flow.
      const previous = await context.store.get<StoredWebhook>(STORE_KEY);
      if (previous) {
        await automatumRequest(context.auth, HttpMethod.DELETE, `${PATHS.webhooks}/${previous.id}`).catch(
          (error) => {
            if (!(error instanceof AutomatumApiError && error.status === 404)) throw error;
          },
        );
        await context.store.delete(STORE_KEY);
      }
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
      const body = context.payload.body as { id?: string; type?: string } | null;
      if (!body || typeof body !== 'object') return [];
      if (body?.type && body.type !== config.eventType) return [];
      if (!body?.id) return [body];
      // The platform drops a second delivery of the same key within 30 seconds, atomically.
      // No store-based claim here: a claim written before the run exists would drop the
      // event for good if run creation failed and Automatum retried.
      return [{ ...body, [DEDUPE_KEY_PROPERTY]: `automatum:${body.id}` }];
    },
    async test(context) {
      if (!config.samplePath) return [sample];
      // The API pages oldest first, so read every page and keep the newest three.
      const records = (await listAll(context.auth, config.samplePath))
        .sort((a, b) => timeOf(b) - timeOf(a))
        .slice(0, 3);
      // Shape each sample like a live delivery, so flows map only fields that live events carry.
      return records.map((record) => ({
        id: `evt_test_${record['id']}`,
        type: config.eventType,
        created: record['updatedAt'] ?? record['createdAt'],
        organizationId: record['organizationId'],
        data: config.toData(record),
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
  toData: entitlementData,
  sampleData: ENTITLEMENT_SAMPLE,
});

export const updatedSubscription = marketplaceTrigger({
  name: 'updated_subscription',
  displayName: 'Updated Marketplace Subscription',
  description: 'Triggers when a marketplace subscription changes, for example a renewal or plan change.',
  aiDescription:
    'Fires when an existing marketplace subscription changes, such as a renewal, plan or quantity change (event entitlement.updated). Use New Marketplace Subscription for first-time purchases.',
  eventType: 'entitlement.updated',
  samplePath: PATHS.entitlements,
  toData: entitlementData,
  sampleData: ENTITLEMENT_SAMPLE,
});

export const cancelledSubscription = marketplaceTrigger({
  name: 'cancelled_subscription',
  displayName: 'Cancelled Marketplace Subscription',
  description: 'Triggers when a marketplace subscription is cancelled.',
  aiDescription:
    'Fires when a buyer cancels or the marketplace ends a subscription (event entitlement.cancelled). Use it for churn alerts and offboarding.',
  eventType: 'entitlement.cancelled',
  samplePath: PATHS.entitlements,
  toData: entitlementData,
  sampleData: ENTITLEMENT_SAMPLE,
});

export const newPrivateOffer = marketplaceTrigger({
  name: 'new_private_offer',
  displayName: 'New Private Offer',
  description: 'Triggers when a private offer is created.',
  aiDescription:
    'Fires when a private offer is created in Automatum (event private_offer.created). The payload holds the offer under data.',
  eventType: 'private_offer.created',
  samplePath: PATHS.privateOffers,
  toData: (record) => pick(record, ['id', 'listingId', 'vendorOfferId', 'status', 'details']),
  sampleData: {
    id: 'po_sample',
    listingId: 'listing_sample',
    vendorOfferId: 'offer-sample',
    status: 'created',
    details: { summary: { offerName: 'Sample offer' } },
  },
});

export const failedMeteringEvent = marketplaceTrigger({
  name: 'failed_metering_event',
  displayName: 'Failed Metering Event',
  description: 'Triggers when the cloud marketplace rejects a usage (metering) record.',
  aiDescription:
    'Fires when a cloud marketplace rejects a usage (metering) record (event metering.failed). Use it to alert on billing that did not go through.',
  eventType: 'metering.failed',
  toData: (record) => record,
  sampleData: {
    id: 'met_sample',
    listingId: 'listing_sample',
    customerId: 'cust_sample',
    status: 'failed',
    message: 'AWS Marketplace rejected the usage record',
    details: { reportingDate: '2026-12-09T10:00:00.000Z', usages: [{ apiKey: 'api_calls', units: 5 }] },
  },
});
