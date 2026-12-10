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
import { freshserviceListPages, pollSince, markPollStart, withBoundary } from '../common/client';
import { freshserviceSchemas } from '../common/schemas';

const polling: Polling<
  AppConnectionValueForAuthProperty<typeof freshserviceAuth>,
  Record<string, never>
> = {
  strategy: DedupeStrategy.TIMEBASED,
  async items({ auth, store, lastFetchEpochMS }) {
    const records =
      lastFetchEpochMS === 0
        ? await freshserviceListPages<FreshserviceTicket>({
            auth,
            endpoint: 'tickets',
            key: 'tickets',
            perPage: 10,
            maxPages: 1,
            allowTruncation: true,
            queryParams: { order_type: 'desc' },
          })
        : await freshserviceListPages<FreshserviceTicket>({
            auth,
            endpoint: 'tickets',
            key: 'tickets',
            queryParams: { updated_since: pollSince(lastFetchEpochMS), order_type: 'asc' },
          });
    return withBoundary({ store, lastFetchEpochMS, records, timeOf: (record) => record.updated_at, keyOnContent: true });
  },
};

export const updatedTicket = createTrigger({
  auth: freshserviceAuth,
  name: 'updated_ticket',
  classification: 'READ',
  outputSchema: freshserviceSchemas.ticket,
  displayName: 'Updated Ticket',
  description: 'Triggers when an existing ticket is updated in Freshservice. Note: newly created tickets may also fire this trigger because their updated_at matches created_at.',
  aiMetadata: {
    description: 'Fires when an existing ticket is modified in Freshservice (e.g. status, priority, assignment, or content change), representing the latest state of that ticket. Polls every page of records since the last check, by last-updated time across all tickets in the account; note that newly created tickets can also fire this because their updated time initially equals their creation time.',
  },
  props: {},
  sampleData: {
    id: 1,
    subject: 'Unable to access email',
    description: '<div>I cannot log into my email account since this morning.</div>',
    status: 3,
    priority: 3,
    requester_id: 1,
    responder_id: 5,
    department_id: 2,
    group_id: 1,
    type: 'Incident',
    source: 2,
    created_at: '2025-01-15T09:30:00Z',
    updated_at: '2025-01-15T11:45:00Z',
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

interface FreshserviceTicket {
  id: number;
  subject: string;
  description: string;
  status: number;
  priority: number;
  requester_id: number;
  responder_id: number | null;
  department_id: number | null;
  group_id: number | null;
  type: string;
  source: number;
  created_at: string;
  updated_at: string;
}
