import {
  createTrigger,
  TriggerStrategy,
  AppConnectionValueForAuthProperty,
} from '@activepieces/pieces-framework';
import {
  DedupeStrategy,
  Polling,
  pollingHelper,
} from '@activepieces/pieces-common';
import { freshserviceAuth } from '../../';
import {
  freshserviceListPages,
  REQUESTER_FILTER_MAX_PAGES,
  REQUESTER_FILTER_PAGE_SIZE,
  markPollStart,
  withBoundary,
} from '../common/client';
import { freshserviceSchemas } from '../common/schemas';

function utcDate(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 10);
}

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof freshserviceAuth>,
  Record<string, never>
> = {
  strategy: DedupeStrategy.TIMEBASED,
  async items({ auth, store, lastFetchEpochMS }) {
    const records =
      lastFetchEpochMS === 0
        ? await freshserviceListPages<FreshserviceRequester>({
            auth,
            endpoint: 'requesters',
            key: 'requesters',
            perPage: 10,
            maxPages: 1,
            allowTruncation: true,
            queryParams: {},
          })
        : await freshserviceListPages<FreshserviceRequester>({
            auth,
            endpoint: 'requesters',
            key: 'requesters',
            perPage: REQUESTER_FILTER_PAGE_SIZE,
            maxPages: REQUESTER_FILTER_MAX_PAGES,
            allowTruncation: true,
            queryParams: { query: `"created_at:>'${utcDate(lastFetchEpochMS)}'"` },
          });
    return withBoundary({ store, lastFetchEpochMS, records, timeOf: (record) => record.created_at });
  },
};

export const newRequester = createTrigger({
  auth: freshserviceAuth,
  name: 'new_requester',
  classification: 'READ',
  outputSchema: freshserviceSchemas.requester,
  displayName: 'New Requester',
  description: 'Triggers when a new requester (user) is created in Freshservice. Picks up at most 1,200 requesters created per poll.',
  aiMetadata: {
    description: 'Fires when a new requester (end-user) record is created in Freshservice, representing a person newly onboarded into the help desk. Reads up to 1,200 requesters created on or after the day of the last check per poll; more than that are skipped. Polls since the last check, by creation time across all requesters in the account.',
  },
  props: {},
  sampleData: {
    id: 1,
    first_name: 'Jane',
    last_name: 'Doe',
    primary_email: 'jane.doe@example.com',
    job_title: 'Software Engineer',
    phone: '+1-555-0100',
    mobile_phone_number: '+1-555-0101',
    created_at: '2025-01-15T09:30:00Z',
    updated_at: '2025-01-15T09:30:00Z',
  },
  type: TriggerStrategy.POLLING,

  async test(context) {
    return await pollingHelper.test(polling, context);
  },

  async onEnable(context) {
    const hadCheckpoint = (await context.store.get<number>('lastPoll')) !== null;
    await pollingHelper.onEnable(polling, context);
    if (!hadCheckpoint || !context.isRepublish) {
      await markPollStart({ store: context.store, epochMs: Number(await context.store.get<number>('lastPoll')) || Date.now() });
    }
  },

  async onDisable(context) {
    await pollingHelper.onDisable(polling, context);
  },

  async run(context) {
    return await pollingHelper.poll(polling, context);
  },
});

interface FreshserviceRequester {
  id: number;
  first_name: string;
  last_name: string;
  primary_email: string;
  job_title: string | null;
  phone: string | null;
  mobile_phone_number: string | null;
  created_at: string;
  updated_at: string;
}
