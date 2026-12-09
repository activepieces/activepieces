import {
  createTrigger,
  Property,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sideQuestAuth } from '../..';
import { sideQuestRequest } from '../common';

type Quest = { id: string; status: string } & Record<string, unknown>;

const STATUSES = [
  { label: 'Proof submitted', value: 'submitted' },
  { label: 'Approved', value: 'approved' },
  { label: 'Paid', value: 'paid' },
  { label: 'Disputed', value: 'disputed' },
  { label: 'Cancelled', value: 'cancelled' },
  { label: 'Accepted by a quester', value: 'claimed' },
];

async function listQuests(apiKey: string): Promise<Quest[]> {
  const list = await sideQuestRequest<Quest[]>({
    apiKey,
    method: HttpMethod.GET,
    path: '/v1/quests',
    query: { limit: '100' },
  });
  return Array.isArray(list) ? list : [];
}

function snapshot(list: Quest[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const q of list) out[q.id] = q.status;
  return out;
}

export const questUpdated = createTrigger({
  auth: sideQuestAuth,
  name: 'quest_updated',
  displayName: 'Quest Updated',
  description: 'Runs when one of your quests reaches a status you pick, like proof submitted.',
  classification: 'READ',
  aiMetadata: {
    description:
      'Fires when a SideQuest quest posted by this account changes to one of the selected statuses, such as submitted (the quester sent answers and proof). Delivers the full quest.',
  },
  props: {
    statuses: Property.StaticMultiSelectDropdown({
      displayName: 'Statuses',
      required: true,
      defaultValue: ['submitted'],
      options: { options: STATUSES },
    }),
  },
  sampleData: {
    event: 'submitted',
    previous_status: 'claimed',
    quest: {
      id: 'q_0123456789abcdef01234567',
      status: 'submitted',
      template: 'phone_call',
      title: 'Call Joe’s Hardware',
      reward_usd: 0.8,
      fee_usd: 0.2,
    },
  },
  type: TriggerStrategy.POLLING,
  async onEnable(context) {
    await context.store.put('statuses', snapshot(await listQuests(context.auth.secret_text)));
  },
  async onDisable(context) {
    await context.store.delete('statuses');
  },
  async test(context) {
    const picked = context.propsValue.statuses ?? [];
    const list = await listQuests(context.auth.secret_text);
    return list
      .filter((q) => picked.includes(q.status))
      .slice(0, 5)
      .map((q) => ({ event: q.status, previous_status: null, quest: q }));
  },
  async run(context) {
    const picked = context.propsValue.statuses ?? [];
    const seen = (await context.store.get<Record<string, string>>('statuses')) ?? {};
    const list = await listQuests(context.auth.secret_text);
    const fired = list
      .filter((q) => seen[q.id] !== q.status && picked.includes(q.status))
      .map((q) => ({ event: q.status, previous_status: seen[q.id] ?? null, quest: q }));
    await context.store.put('statuses', snapshot(list));
    return fired.reverse();
  },
});
