import {
    DedupeStrategy,
    Polling,
    pollingHelper,
} from '@activepieces/pieces-common';
import {
    AppConnectionValueForAuthProperty,
    MarkdownVariant,
    Property,
    TriggerStrategy,
    createTrigger,
} from '@activepieces/pieces-framework';
import { salesforcePolling } from '../common/polling';

import { salesforceAuth } from '../..';
import { newUpdatedFileTriggerOutputSchema } from '../output-schemas';

export const newUpdatedFile = createTrigger({
    auth: salesforceAuth,
    name: 'new_updated_file',
    classification: 'READ',
    displayName: 'New or Updated File',
    description: 'Fires when a file is added or changed. Classic attachments are not included.',
    aiMetadata: {
        description: 'Fires whenever a Salesforce Files ContentDocument is created or modified, detected by polling for records whose LastModifiedDate is later than the last poll. Sharing changes and other system-only updates that leave LastModifiedDate unchanged do not fire. Each event represents the current state of one file and includes its fields plus a Type of ContentDocument. Does not fire for classic Attachments or Notes.',
    },
    outputSchema: newUpdatedFileTriggerOutputSchema,
    props: {
        scope_info: Property.MarkDown({
            value: 'Watches Salesforce Files. Classic attachments and notes are not included.',
            variant: MarkdownVariant.INFO,
        }),
    },
    sampleData: {
        "Id": "0697Q000002qB9iQAE",
        "Title": "My Document.pdf",
        "LastModifiedDate": "2025-10-10T12:00:00.000Z",
        "Type": "ContentDocument"
    },
    type: TriggerStrategy.POLLING,
    async test(ctx) {
        return await pollingHelper.test(polling, ctx);
    },
    async onEnable(ctx) {
        await salesforcePolling.resetScanCursor({ store: ctx.store, isRepublish: ctx.isRepublish });
        await pollingHelper.onEnable(polling, ctx);
    },
    async onDisable(ctx) {
        await pollingHelper.onDisable(polling, ctx);
    },
    async run(ctx) {
        return await pollingHelper.poll(polling, ctx);
    },
});

const polling: Polling<AppConnectionValueForAuthProperty<typeof salesforceAuth>, Record<string, unknown>> = {
    strategy: DedupeStrategy.TIMEBASED,
    items: async ({ auth, store, lastFetchEpochMS }) => {
        const { items: windowItems, part } = await salesforcePolling.fetchWindow({
            auth,
            store,
            object: 'ContentDocument',
            dateField: 'LastModifiedDate',
            lastFetchEpochMS,
            deadline: salesforcePolling.createDeadline(),
        });
        const settlement = salesforcePolling.settleScans({ parts: [part], lastFetchEpochMS });
        const items = settlement.acceptItems({ part, items: windowItems });
        await settlement.commit({ store });
        return items.map((item) => ({ ...item, data: { ...item.data, Type: 'ContentDocument' } }));
    },
};
