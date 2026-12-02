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
import { salesforcesCommon } from '../common';
import { salesforcePolling } from '../common/polling';
import { salesforceUtils } from '../common/utils';

import { salesforceAuth } from '../..';
import { newFieldHistoryEventTriggerOutputSchema } from '../output-schemas';

export const newFieldHistoryEvent = createTrigger({
    auth: salesforceAuth,
    name: 'new_field_history_event',
    classification: 'READ',
    displayName: 'New Field History Event',
    description: 'Fires when a tracked field is updated on a specified object.',
    aiMetadata: {
        description: 'Fires once for each field-history entry recorded when a history-tracked field changes on the selected Salesforce object (for example Account, Contact, or a custom object). Each event represents a single field change and includes the field name, old value, new value, and ParentId (the id of the changed record) for both standard and custom objects. Requires field history tracking to be enabled for that object and field in Salesforce; standard objects use the <Object>History table and custom objects use the <Object>__History table.',
    },
    outputSchema: newFieldHistoryEventTriggerOutputSchema,
    props: {
        object: {
            ...salesforcesCommon.object,
            description: 'Only objects with field history tracking turned on.',
        },
    },
    sampleData: {
        "Id": "0177Q00000s912jQAA",
        "IsDeleted": false,
        "ParentId": "0017Q00000qM8c9QAC",
        "CreatedById": "0057Q000003h3VwQAI",
        "CreatedDate": "2025-10-10T12:00:00.000Z",
        "Field": "Industry",
        "OldValue": "Agriculture",
        "NewValue": "Technology"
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

const polling: Polling<AppConnectionValueForAuthProperty<typeof salesforceAuth>, { object: string | undefined }> = {
    strategy: DedupeStrategy.TIMEBASED,
    items: async ({ auth, store, propsValue, lastFetchEpochMS }) => {
        const { object } = propsValue;
        if (!object) {
            return [];
        }
        const objectName = salesforceUtils.assertApiName({ value: object, fieldName: 'Object' });
        const historyObject = salesforceUtils.getHistoryObjectName(objectName);
        const parentField = salesforceUtils.getHistoryParentField(objectName);
        try {
            const { items: windowItems, part } = await salesforcePolling.fetchWindow({
                auth,
                store,
                object: historyObject,
                dateField: 'CreatedDate',
                lastFetchEpochMS,
                deadline: salesforcePolling.createDeadline(),
            });
            const settlement = salesforcePolling.settleScans({ parts: [part], lastFetchEpochMS });
            const items = settlement.acceptItems({ part, items: windowItems });
            await settlement.commit({ store });
            return items.map((item) => ({
                epochMilliSeconds: item.epochMilliSeconds,
                data: { ...item.data, ParentId: item.data['ParentId'] ?? item.data[parentField] },
            }));
        } catch (error) {
            if (salesforcePolling.isSalesforceErrorCode({ error, errorCode: 'INVALID_TYPE' })) {
                console.warn(`Salesforce has no ${historyObject} table. Turn on field history tracking for ${objectName} to receive events.`);
                return [];
            }
            throw error;
        }
    },
};
