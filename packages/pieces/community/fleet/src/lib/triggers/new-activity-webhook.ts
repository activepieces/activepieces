import { createHash, timingSafeEqual } from 'node:crypto';
import { createTrigger, MarkdownVariant, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { activityOutputSchema, webhookActivitySampleData, FleetActivity, fleetActivity } from '../common/activity';
import { FleetCredentials } from '../common/client';
import { fleetProps } from '../common/props';

export const newActivityWebhookTrigger = createTrigger({
  auth: fleetAuth,
  name: 'new_activity_webhook',
  classification: 'READ',
  displayName: 'New Activity (Instant)',
  description: 'Triggers instantly when Fleet sends an activity to its activities webhook. Needs a one-time setup in Fleet.',
  aiMetadata: {
    description:
      'Fires in real time once per Fleet audit activity delivered by the Fleet activities webhook, optionally filtered by activity type. Each payload is one activity with type, actor, timestamp and details; webhook deliveries carry no activity ID.',
  },
  type: TriggerStrategy.WEBHOOK,
  outputSchema: activityOutputSchema,
  props: {
    setup: Property.MarkDown({
      variant: MarkdownVariant.INFO,
      value: `**Setup in Fleet**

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
      value: 'Fleet keeps one activities webhook URL per server. Saving this URL replaces the current one (for example a SIEM). To keep it, use the **New Activity** trigger instead.',
    }),
    activity_types: fleetProps.activityTypes(),
    other_activity_types: fleetProps.otherActivityTypes(),
    shared_secret: Property.ShortText({
      displayName: 'Shared Secret',
      description: 'Optional. Letters, digits, - and _ only. Add as ?secret=<value>.',
      placeholder: 'my-flow-secret',
      required: false,
    }),
  },
  sampleData: webhookActivitySampleData,
  async onEnable(context) {
    readSecret({ value: context.propsValue.shared_secret });
  },
  async onDisable() {
    return;
  },
  async run(context) {
    const filter = fleetActivity.buildTypeFilter({ selected: context.propsValue.activity_types, other: context.propsValue.other_activity_types });
    return handleWebhook({
      body: context.payload.body,
      queryParams: context.payload.queryParams,
      sharedSecret: context.propsValue.shared_secret,
      filter,
    });
  },
  async test(context) {
    const filter = fleetActivity.buildTypeFilter({ selected: context.propsValue.activity_types, other: context.propsValue.other_activity_types });
    return sampleActivities({ auth: context.auth.props, filter });
  },
});

export const newActivityWebhook = {
  handleWebhook,
  sampleActivities,
};

async function sampleActivities({ auth, filter }: { auth: FleetCredentials; filter: Set<string> | null }): Promise<FleetActivity[]> {
  const latest = await fleetActivity.fetchLatestMatching({ auth, filter, limit: TEST_LIMIT });
  return latest.map((activity) => ({ ...activity, id: null }));
}

function handleWebhook({ body, queryParams, sharedSecret, filter }: { body: unknown; queryParams: Record<string, string> | undefined; sharedSecret: string | undefined | null; filter: Set<string> | null }): FleetActivity[] {
  const expected = readSecret({ value: sharedSecret });
  if (expected.length > 0 && !secretsMatch({ expected, received: queryParams?.['secret'] ?? '' })) {
    return [];
  }
  const activity = fleetActivity.normaliseActivity(body);
  if (activity === null || !fleetActivity.matchesTypes({ activity, filter })) {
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
