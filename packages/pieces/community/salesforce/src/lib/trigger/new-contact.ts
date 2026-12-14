import {
    DedupeStrategy,
    Polling,
    pollingHelper,
} from '@activepieces/pieces-common';
import {
    AppConnectionValueForAuthProperty,
    TriggerStrategy,
    createTrigger,
} from '@activepieces/pieces-framework';
import { salesforcePolling } from '../common/polling';

import { salesforceAuth } from '../..';
import { newContactTriggerOutputSchema } from '../output-schemas';

export const newContact = createTrigger({
    auth: salesforceAuth,
    name: 'new_contact',
    classification: 'READ',
    displayName: 'New Contact',
    description: 'Fires when a new Contact record is created in Salesforce.',
    aiMetadata: {
        description: 'Fires once for each new Contact record created in Salesforce, emitting all fields of the created Contact. Detected by polling for records whose CreatedDate is later than the last poll. Does not fire on updates to existing Contacts.',
    },
    outputSchema: newContactTriggerOutputSchema,
    props: {},
    sampleData: {
        "Id": "0037Q000005x4aXUAQ",
        "AccountId": "0017Q00000qM8c9QAC",
        "Name": "Jane Doe",
        "CreatedDate": "2025-10-10T12:00:00.000Z",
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

const polling: Polling<AppConnectionValueForAuthProperty<typeof salesforceAuth>, Record<string, never>> = {
    strategy: DedupeStrategy.TIMEBASED,
    items: async ({ auth, store, lastFetchEpochMS }) => {
        const { items: windowItems, part } = await salesforcePolling.fetchWindow({
            auth,
            store,
            object: 'Contact',
            dateField: 'CreatedDate',
            lastFetchEpochMS,
            deadline: salesforcePolling.createDeadline(),
        });
        const settlement = salesforcePolling.settleScans({ parts: [part], lastFetchEpochMS });
        const items = settlement.acceptItems({ part, items: windowItems });
        await settlement.commit({ store });
        return items;
    },
};
