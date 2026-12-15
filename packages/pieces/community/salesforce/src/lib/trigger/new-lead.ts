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
import { newLeadTriggerOutputSchema } from '../output-schemas';

export const newLead = createTrigger({
    auth: salesforceAuth,
    name: 'new_lead',
    classification: 'READ',
    displayName: 'New Lead',
    description: 'Fires when a new Lead record is created in Salesforce.',
    aiMetadata: {
        description: 'Fires once for each new Lead record created in Salesforce, emitting all fields of the created Lead. Detected by polling for records whose CreatedDate is later than the last poll. Does not fire on updates to existing Leads or when a Lead is converted.',
    },
    outputSchema: newLeadTriggerOutputSchema,
    props: {},
    sampleData: {
        "Id": "00Q7Q000003x4aXUAQ",
        "Company": "ACME Inc.",
        "Name": "John Doe",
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
            object: 'Lead',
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
