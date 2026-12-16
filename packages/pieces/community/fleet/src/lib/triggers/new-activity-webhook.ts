import { createHash, timingSafeEqual } from 'node:crypto';
import { createTrigger, MarkdownVariant, Property, Store, TriggerStrategy } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { ActivityFieldFilter, activityOutputSchema, webhookActivitySampleData, FleetActivity, fleetActivity } from '../common/activity';
import { fleetActivitiesWebhook } from '../common/activities-webhook';
import { FleetCredentials } from '../common/client';
import { fleetProps } from '../common/props';

export const newActivityWebhookTrigger = createTrigger({
  auth: fleetAuth,
  name: 'new_activity_webhook',
  classification: 'READ',
  displayName: 'New Activity (Instant)',
  description: 'Real time, but only one flow per Fleet server can use it. Sets itself up with a Fleet admin token, otherwise follow the setup steps. Can filter by type, actor, host or details.',
  aiMetadata: {
    description:
      'Fires in real time once per Fleet audit activity delivered by the Fleet activities webhook, which the flow registers in Fleet when turned on if the token is a global admin and no other URL is set, optionally filtered by activity type, actor, host and detail values; non-matching activities start no run. Each payload is one activity with type, actor, timestamp and details; webhook deliveries carry no activity ID.',
  },
  type: TriggerStrategy.WEBHOOK,
  outputSchema: activityOutputSchema,
  props: {
    setup: Property.MarkDown({
      variant: MarkdownVariant.INFO,
      value: `**Setup in Fleet**

When you turn the flow on, Activepieces sets this URL in Fleet for you if the connection's user is a Fleet global admin and no other activities webhook URL is set. Turning the flow off removes it again.

Otherwise (another role, or Fleet managed with GitOps), set it once by hand:

1. In Fleet, open the **Dashboard**, find the **Activity** card and click **Manage automations**.
2. Turn it on and paste this URL as the destination URL:
\`\`\`text
{{webhookUrl}}
\`\`\`
If you set a **Shared Secret** below, add \`?secret=<your secret>\` to the end of the URL.
3. Save.`,
    }),
    replace_warning: Property.MarkDown({
      variant: MarkdownVariant.WARNING,
      value: 'Fleet keeps one activities webhook URL per server. If another URL is already set (for example a SIEM), this flow will not turn on, so it never replaces it. To keep that URL, or to use Fleet activities in more than one flow, use the **New Activity** trigger instead.',
    }),
    activity_types: fleetProps.activityTypes(),
    other_activity_types: fleetProps.otherActivityTypes(),
    actor: fleetProps.actorFilter(),
    host: fleetProps.hostFilter(),
    detail_matches: fleetProps.detailsFilter(),
    shared_secret: Property.ShortText({
      displayName: 'Shared Secret',
      description: 'Optional. Letters, digits, - and _ only. Add as ?secret=<value>.',
      placeholder: 'my-flow-secret',
      required: false,
    }),
  },
  sampleData: webhookActivitySampleData,
  async onEnable(context) {
    await enableWebhook({ auth: context.auth.props, webhookUrl: context.webhookUrl, secretValue: context.propsValue.shared_secret, store: context.store });
  },
  async onDisable(context) {
    await disableWebhook({ auth: context.auth.props, webhookUrl: context.webhookUrl, isRepublish: context.isRepublish, store: context.store });
  },
  async run(context) {
    const filter = fleetActivity.buildTypeFilter({ selected: context.propsValue.activity_types, other: context.propsValue.other_activity_types });
    const fieldFilter = fleetActivity.buildFieldFilter({ actor: context.propsValue.actor, host: context.propsValue.host, details: context.propsValue.detail_matches });
    return handleWebhook({
      body: context.payload.body,
      queryParams: context.payload.queryParams,
      sharedSecret: context.propsValue.shared_secret,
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

async function enableWebhook({ auth, webhookUrl, secretValue, store }: { auth: FleetCredentials; webhookUrl: string; secretValue: string | undefined | null; store: Store }): Promise<void> {
  const secret = readSecret({ value: secretValue });
  const result = await fleetActivitiesWebhook.register({ auth, webhookUrl, secret });
  if (result.outcome === 'registered' || result.outcome === 'reused') {
    await store.put(REGISTERED_URL_KEY, result.destinationUrl);
  } else if (result.outcome !== 'skipped_test') {
    await store.delete(REGISTERED_URL_KEY);
  }
}

async function disableWebhook({ auth, webhookUrl, isRepublish, store }: { auth: FleetCredentials; webhookUrl: string; isRepublish: boolean | undefined; store: Store }): Promise<void> {
  if (isRepublish !== undefined || fleetActivitiesWebhook.isTestUrl(webhookUrl)) {
    return;
  }
  const registeredUrl = await store.get<string>(REGISTERED_URL_KEY);
  await fleetActivitiesWebhook.unregister({ auth, webhookUrl, registeredUrl });
  await store.delete(REGISTERED_URL_KEY);
}

async function sampleActivities({ auth, filter, fieldFilter = null }: { auth: FleetCredentials; filter: Set<string> | null; fieldFilter?: ActivityFieldFilter | null }): Promise<FleetActivity[]> {
  const latest = await fleetActivity.fetchLatestMatching({ auth, filter, fieldFilter, limit: TEST_LIMIT });
  return latest.map((activity) => ({ ...activity, id: null }));
}

function handleWebhook({ body, queryParams, sharedSecret, filter, fieldFilter = null }: { body: unknown; queryParams: Record<string, string> | undefined; sharedSecret: string | undefined | null; filter: Set<string> | null; fieldFilter?: ActivityFieldFilter | null }): FleetActivity[] {
  const expected = readSecret({ value: sharedSecret });
  if (expected.length > 0 && !secretsMatch({ expected, received: queryParams?.['secret'] ?? '' })) {
    return [];
  }
  const activity = fleetActivity.normaliseActivity(body);
  if (activity === null || !fleetActivity.matchesTypes({ activity, filter }) || !fleetActivity.matchesFields({ activity, filter: fieldFilter })) {
    return [];
  }
  return [activity];
}

function readSecret({ value }: { value: string | undefined | null }): string {
  const secret = value?.trim() ?? '';
  if (secret.length > 0 && !/^[A-Za-z0-9_-]+$/.test(secret)) {
    throw new Error('Shared Secret can only contain letters, digits, - and _.');
  }
  return secret;
}

function secretsMatch({ expected, received }: { expected: string; received: string }): boolean {
  const a = createHash('sha256').update(expected).digest();
  const b = createHash('sha256').update(received).digest();
  return timingSafeEqual(a, b);
}

const TEST_LIMIT = 5;
const REGISTERED_URL_KEY = 'fleet_activities_webhook_url';
