import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createTrigger, MarkdownVariant, Property, Store, TriggerStrategy } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { ActivityFieldFilter, activityOutputSchema, webhookActivitySampleData, FleetActivity, fleetActivity } from '../common/activity';
import { fleetActivitiesWebhook } from '../common/activities-webhook';
import { FleetCredentials, fleetClient } from '../common/client';
import { fleetProps } from '../common/props';

export const newActivityWebhookTrigger = createTrigger({
  auth: fleetAuth,
  name: 'new_activity_webhook',
  classification: 'READ',
  displayName: 'New Activity (Instant)',
  description: 'Real time, but only one flow per Fleet server can use it. Sets itself up in Fleet with an admin token. Can filter by type, actor, host or details.',
  aiMetadata: {
    description:
      'Fires in real time once per Fleet audit activity delivered by the Fleet activities webhook, which the flow registers in Fleet (with a generated secret) when turned on; turning on fails if the token is not a global admin, Fleet is managed with GitOps (unless Fleet still has the URL this flow set, turned on, from an earlier turn-on), or another URL is already set; optionally filtered by activity type, actor, host and detail values; non-matching activities start no run. Each payload is one activity with type, actor, timestamp and details; webhook deliveries carry no activity ID.',
  },
  type: TriggerStrategy.WEBHOOK,
  outputSchema: activityOutputSchema,
  props: {
    replace_warning: Property.MarkDown({
      variant: MarkdownVariant.WARNING,
      value: 'Turning the flow on sets its webhook in Fleet, so the connection needs a Fleet global admin token. Fleet keeps one activities webhook per server: if another URL is set (another flow or a SIEM), this flow will not turn on. To use Fleet activities in more than one flow, use **New Activity** instead. Turning on takes 15 to 30 seconds; activities in that time, including while you publish changes to this trigger, start no run. If Fleet cannot be reached, or the token can no longer edit its settings, when you turn the flow off or replace this trigger, clear the URL in Fleet yourself.',
    }),
    activity_types: fleetProps.activityTypes(),
    other_activity_types: fleetProps.otherActivityTypes(),
    actor: fleetProps.actorFilter(),
    host: fleetProps.hostFilter(),
    detail_matches: fleetProps.detailsFilter(),
  },
  sampleData: webhookActivitySampleData,
  async onEnable(context) {
    fleetActivity.buildFieldFilter({ actor: context.propsValue.actor, host: context.propsValue.host, details: context.propsValue.detail_matches });
    await enableWebhook({ auth: context.auth.props, webhookUrl: context.webhookUrl, isRepublish: context.isRepublish, store: context.store });
  },
  async onDisable(context) {
    await disableWebhook({ auth: context.auth.props, webhookUrl: context.webhookUrl, isRepublish: context.isRepublish, store: context.store });
  },
  async run(context) {
    const filter = fleetActivity.buildTypeFilter({ selected: context.propsValue.activity_types, other: context.propsValue.other_activity_types });
    const fieldFilter = fleetActivity.buildFieldFilter({ actor: context.propsValue.actor, host: context.propsValue.host, details: context.propsValue.detail_matches });
    const sharedSecret = await context.store.get<string>(SECRET_KEY);
    return handleWebhook({
      body: context.payload.body,
      queryParams: context.payload.queryParams,
      sharedSecret,
      filter,
      fieldFilter,
    });
  },
  async test(context) {
    const filter = fleetActivity.buildTypeFilter({ selected: context.propsValue.activity_types, other: context.propsValue.other_activity_types });
    const fieldFilter = fleetActivity.buildFieldFilter({ actor: context.propsValue.actor, host: context.propsValue.host, details: context.propsValue.detail_matches });
    return sampleActivities({ auth: context.auth.props, filter, fieldFilter });
  },
});

export const newActivityWebhook = {
  handleWebhook,
  enableWebhook,
  disableWebhook,
  sampleActivities,
};

async function enableWebhook({ auth, webhookUrl, isRepublish, store, settleMs }: { auth: FleetCredentials; webhookUrl: string; isRepublish?: boolean; store: Store; settleMs?: number }): Promise<void> {
  if (fleetActivitiesWebhook.isTestUrl(webhookUrl)) {
    return;
  }
  const registered = await store.get<string>(REGISTERED_URL_KEY);
  if (isRepublish === true && typeof registered === 'string' && registered.length > 0) {
    return;
  }
  const stored = await store.get<string>(SECRET_KEY);
  const storedServer = await store.get<string>(SERVER_KEY);
  const server = serverKey(auth.serverUrl);
  const sameServer = typeof storedServer !== 'string' || storedServer === server;
  const secret = sameServer && typeof stored === 'string' && stored.length > 0 ? stored : randomBytes(SECRET_BYTES).toString('base64url');
  await store.put(SECRET_KEY, secret);
  await store.put(SERVER_KEY, server);
  const result = await fleetActivitiesWebhook.register({ auth, webhookUrl, secret, settleMs });
  if (result.outcome === 'registered' || result.outcome === 'reused') {
    await store.put(REGISTERED_URL_KEY, result.destinationUrl);
  }
}

async function disableWebhook({ auth, webhookUrl, isRepublish, store }: { auth: FleetCredentials; webhookUrl: string; isRepublish: boolean | undefined; store: Store }): Promise<void> {
  if (isRepublish === true || fleetActivitiesWebhook.isTestUrl(webhookUrl)) {
    return;
  }
  const registeredUrl = await store.get<string>(REGISTERED_URL_KEY);
  const result = await fleetActivitiesWebhook.unregister({ auth, webhookUrl, registeredUrl });
  if (result === 'kept_by_gitops') {
    return;
  }
  await store.delete(REGISTERED_URL_KEY);
  if (isRepublish === false) {
    return;
  }
  await store.delete(SECRET_KEY);
  await store.delete(SERVER_KEY);
}

function serverKey(serverUrl: string): string {
  return fleetClient.normaliseServerUrl(serverUrl).toLowerCase();
}

async function sampleActivities({ auth, filter, fieldFilter = null }: { auth: FleetCredentials; filter: Set<string> | null; fieldFilter?: ActivityFieldFilter | null }): Promise<FleetActivity[]> {
  const latest = await fleetActivity.fetchLatestMatching({ auth, filter, fieldFilter, limit: TEST_LIMIT });
  return latest.map((activity) => ({ ...activity, id: null }));
}

function handleWebhook({ body, queryParams, sharedSecret, filter, fieldFilter = null }: { body: unknown; queryParams: Record<string, string> | undefined; sharedSecret: string | undefined | null; filter: Set<string> | null; fieldFilter?: ActivityFieldFilter | null }): FleetActivity[] {
  const expected = sharedSecret?.trim() ?? '';
  if (expected.length === 0 || !secretsMatch({ expected, received: queryParams?.['secret'] ?? '' })) {
    return [];
  }
  const activity = fleetActivity.normaliseActivity(body);
  if (activity === null || !fleetActivity.matchesTypes({ activity, filter }) || !fleetActivity.matchesFields({ activity, filter: fieldFilter })) {
    return [];
  }
  return [activity];
}

function secretsMatch({ expected, received }: { expected: string; received: string }): boolean {
  const a = createHash('sha256').update(expected).digest();
  const b = createHash('sha256').update(received).digest();
  return timingSafeEqual(a, b);
}

const TEST_LIMIT = 5;
const REGISTERED_URL_KEY = 'fleet_activities_webhook_url';
const SECRET_KEY = 'fleet_activities_webhook_secret';
const SERVER_KEY = 'fleet_activities_webhook_server';
const SECRET_BYTES = 24;
