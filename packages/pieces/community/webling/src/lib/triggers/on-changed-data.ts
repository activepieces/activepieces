import {
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { weblingAuth } from '../auth';
import {
  carryLegacyChangeSet,
  getChanges,
  hasAnyChange,
  pollByRevision,
  storeCurrentRevision,
} from '../common/helpers';
import { WeblingChanges } from '../common/types';

const STORE_KEY = 'webling_changed_data_revision';
const PENDING_KEY = 'webling_changed_data_pending';

export const onChangedData = createTrigger({
  auth: weblingAuth,
  name: 'onChangedData',
  displayName: 'On Changed Data',
  description:
    'Triggers when records were added, updated or deleted, or field definitions or settings changed, since the last check. Checks with no changes do not trigger.',
  aiMetadata: {
    description:
      'Fires when any Webling data changes since the last poll, covering creations, updates, and deletions across all object types, plus field definition and settings changes (members, accounts, calendar events, documents, and more). Represents a batch of changed and deleted record IDs since the previous run, not a single record event. Does not fire when nothing changed. If Webling resets its change history (for example after API key permission changes), changes from that gap are skipped.',
  },
  props: {},
  sampleData: {
    objects: {
      account: [244, 246],
      accountgroup: [242],
      accountgrouptemplate: [241],
      accounttemplate: [243, 245, 247, 248, 250],
      apikey: [5241],
      article: [4579, 4580],
      articlegroup: [4578],
      calendar: [235, 4428],
      calendarevent: [4431, 4434, 4435, 4436],
      comment: [4423],
      debitor: [1205, 1208],
      debitorcategory: [650],
      document: [4506],
      documentgroup: [114],
      domain: [1771],
      email: [5085],
      entry: [321, 323, 338],
      entrygroup: [320, 322, 337],
      file: [4525],
      member: [4270, 4271, 398, 399],
      memberform: [4491],
      membergroup: [100],
      page: [4495],
      participant: [4460],
      period: [240],
      periodchain: [239],
      periodgroup: [238],
      settings: [233],
      template: [228],
      user: [120, 343, 345],
    },
    deleted: [235],
    context: [],
    definitions: ['member'],
    settings: false,
    quota: true,
    subscription: true,
    revision: 4758,
    version: 2560,
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    const changes = await getChanges({ auth: context.auth, sinceEpochMS: 0 });
    return [changes];
  },
  async onEnable(context) {
    const carried = await carryLegacyChangeSet({
      auth: context.auth,
      store: context.store,
      storeKey: STORE_KEY,
      pendingKey: PENDING_KEY,
      isRepublish: context.isRepublish,
    });
    if (carried) {
      return;
    }
    await storeCurrentRevision({
      auth: context.auth,
      store: context.store,
      storeKey: STORE_KEY,
      isRepublish: context.isRepublish,
      pendingKey: PENDING_KEY,
    });
  },
  async onDisable() {
    return;
  },
  async run(context) {
    const carried = await context.store.get<WeblingChanges>(PENDING_KEY);
    const items = await pollByRevision({
      auth: context.auth,
      store: context.store,
      storeKey: STORE_KEY,
      collect: async (changes) => (hasAnyChange({ changes }) ? [changes] : []),
    });
    if (carried === null || carried === undefined) {
      return items;
    }
    await context.store.delete(PENDING_KEY);
    return [carried, ...items];
  },
});
