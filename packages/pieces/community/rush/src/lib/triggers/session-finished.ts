import {
  AppConnectionValueForAuthProperty,
  createTrigger,
  Property,
  StaticPropsValue,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import {
  DedupeStrategy,
  HttpMethod,
  Polling,
  pollingHelper,
} from '@activepieces/pieces-common';
import { rushAuth } from '../auth';
import { flattenSession, rushApiCall, RushSession } from '../common';

const props = {
  status: Property.StaticDropdown({
    displayName: 'Status',
    description: 'Which ending starts the flow.',
    required: true,
    defaultValue: 'completed',
    options: {
      options: [
        { label: 'Completed', value: 'completed' },
        {
          label: 'Needs review (finished without the proof asked for)',
          value: 'needs_review',
        },
        { label: 'Failed', value: 'failed' },
      ],
    },
  }),
};

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof rushAuth>,
  StaticPropsValue<typeof props>
> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue }) => {
    const body = await rushApiCall<{ sessions: RushSession[] }>({
      auth: auth.props,
      method: HttpMethod.GET,
      path: '/sessions',
      queryParams: { status: propsValue.status, limit: '100' },
    });
    return body.sessions.map((session) => ({
      epochMilliSeconds: new Date(
        session.completed_at ?? session.created_at ?? 0
      ).getTime(),
      data: flattenSession(session),
    }));
  },
};

export const sessionFinishedTrigger = createTrigger({
  auth: rushAuth,
  name: 'session_finished',
  classification: 'READ',
  displayName: 'Session Finished',
  description:
    'Starts when a Rush session in your organization ends with the chosen status.',
  aiMetadata: {
    description:
      'Fires once for each Rush session in the organization that ends with the chosen status (completed by default), with its answer, pull request and cost.',
  },
  props,
  sampleData: {
    execution_id: '7c1e9a4f-2b6d-4f83-a5c0-9e3d1b8f6a24',
    org_id: '0b6f3c52-8d1e-4a7b-9c55-2f1e8d7a6b90',
    status: 'completed',
    harness: 'claude',
    model: 'claude-sonnet-5-5',
    result: 'Pinned the clock in checkout.spec.ts and opened PR 412.',
    pr_url: 'https://github.com/acme/web/pull/412',
    total_cost_usd: 0.42,
    created_at: '2026-10-09T00:56:44.205Z',
    completed_at: '2026-10-09T01:03:10.512Z',
    finished: true,
    recap_headline: 'Fixed the flaky checkout test',
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    return await pollingHelper.test(polling, context);
  },
  async onEnable(context) {
    await pollingHelper.onEnable(polling, context);
  },
  async onDisable(context) {
    await pollingHelper.onDisable(polling, context);
  },
  async run(context) {
    return await pollingHelper.poll(polling, context);
  },
});
