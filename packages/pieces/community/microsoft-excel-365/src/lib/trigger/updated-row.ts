import {
    AppConnectionValueForAuthProperty,
    Property,
    Store,
    createTrigger,
} from '@activepieces/pieces-framework';
import { TriggerStrategy } from '@activepieces/pieces-framework';
import { excelCommon } from '../common/common';
import { commonProps } from '../common/props';
import { createRowKeyer, getDrivePath } from '../common/helpers';
import { excelAuth } from '../auth';
import {
    DedupeStrategy,
    Polling,
    pollingHelper,
} from '@activepieces/pieces-common';
import { createHmac } from 'node:crypto';

const triggerName = 'updated_row';

function createRowHash(rowData: unknown[]): string {
    const rowString = JSON.stringify(rowData);
    return createHmac('sha1', 'activepieces').update(rowString).digest('hex');
}

async function getWorksheetRows(auth: ExcelAuthValue, workbookId: string, worksheetId: string, drivePath: string): Promise<{ values?: (string | number | boolean)[][]; columnIndex?: number }> {
    try {
        return await excelCommon.getUsedRange({ workbookId, worksheetId, accessToken: auth.access_token, drivePath, cloudProp: auth.props?.['cloud'] });
    } catch (error) {
        throw new Error(`Failed to fetch worksheet rows: ${error}`);
    }
}

async function getChangedRows({ auth, propsValue, store }: { auth: ExcelAuthValue; propsValue: UpdatedRowProps; store: Store }): Promise<Array<{ epochMilliSeconds: number; data: unknown }>> {
    const { storageSource, siteId, documentId, workbookId, worksheetId } = propsValue;
    const drivePath = getDrivePath(storageSource, siteId, documentId);
    const usedRange = await getWorksheetRows(auth, workbookId, worksheetId, drivePath);
    const allRows = usedRange.values ?? [];

    if (allRows.length === 0) {
        return [];
    }

    const oldHashes = await store.get<Record<number, string>>('row_hashes') ?? {};

    const headers = (propsValue.has_headers && allRows.length > 0) ? allRows[0] : [];
    const dataRows = (propsValue.has_headers && allRows.length > 0) ? allRows.slice(1) : allRows;

    const keyRow = createRowKeyer({ headers, startColumnIndex: usedRange.columnIndex ?? 0 });
    const currentHashes: Record<number, string> = {};
    const changedItems: Array<{ epochMilliSeconds: number; data: unknown }> = [];
    const currentTime = Date.now();

    dataRows.forEach((row, index) => {
        const rowIndex = propsValue.has_headers ? index + 1 : index;
        const newHash = createRowHash(row);
        currentHashes[rowIndex] = newHash;

        const oldHash = oldHashes[rowIndex];

        if (oldHash !== newHash) {
            const formattedRow: Record<string, unknown> = {};

            if (propsValue.has_headers && headers.length > 0) {
                Object.assign(formattedRow, keyRow(row));
            } else {
                row.forEach((cell, colIndex) => {
                    formattedRow[excelCommon.numberToColumnName(colIndex + 1)] = cell;
                });
            }

            changedItems.push({
                epochMilliSeconds: currentTime,
                data: {
                    rowIndex: rowIndex + 1,
                    values: formattedRow,
                    changeType: oldHash ? 'updated' : 'added'
                }
            });
        }
    });

    await store.put('row_hashes', currentHashes);

    return changedItems;
}

const polling: Polling<ExcelAuthValue, UpdatedRowProps> = {
    strategy: DedupeStrategy.TIMEBASED,
    items: getChangedRows,
};

export const updatedRowTrigger = createTrigger({
    auth: excelAuth,
    name: triggerName,
    classification: 'READ',
    displayName: 'Updated Row',
    description: 'Fires when a worksheet row is added or changed.',
    aiMetadata: {
        description: 'Fires when a row in the selected worksheet is added or its cell values change, detected by comparing row content hashes between polls. Each event represents one changed row and returns its 1-based row index, the cell values (keyed by header names when headers are enabled, otherwise by column letters), and a changeType of "added" or "updated". Use this to react to edits or new entries in worksheet rows.',
    },
    propertyGroups: [
        {
            key: 'workbook',
            display: 'section',
            label: 'Workbook',
            icon: 'file',
            props: ['storageSource', 'siteId', 'documentId', 'workbookId', 'worksheetId'],
        },
        {
            key: 'rows',
            display: 'section',
            label: 'Rows',
            icon: 'markdown',
            props: ['has_headers'],
        },
    ],
    props: {
        storageSource: commonProps.storageSource,
        siteId: commonProps.siteId,
        documentId: commonProps.documentId,
        workbookId: commonProps.workbookId,
        worksheetId: commonProps.worksheetId,
        has_headers: Property.Checkbox({
            displayName: "First Row Contains Headers",
            description: "When off, values are keyed by column letter.",
            required: true,
            defaultValue: false,
        })
    },
    type: TriggerStrategy.POLLING,
    sampleData: {
        "rowIndex": 1,
        "values": { "ID": 101, "Product": "Widget", "Price": 19.99 },
        "changeType": "updated"
    },

    onEnable: async (context) => {
        const { storageSource, siteId, documentId } = context.propsValue as any;
        if (storageSource === 'sharepoint' && (!siteId || !documentId)) {
            throw new Error('please select SharePoint site and document library.');
        }
        await pollingHelper.onEnable(polling, context);
        const storedHashes = context.isRepublish
            ? await context.store.get<Record<number, string>>('row_hashes')
            : null;
        if (storedHashes === null || storedHashes === undefined) {
            await getChangedRows({ auth: context.auth, propsValue: context.propsValue, store: context.store });
        }
    },

    onDisable: async (context) => {
        await pollingHelper.onDisable(polling, context);
    },

    run: async (context) => {
        return await pollingHelper.poll(polling, context);
    },

    test: async (context) => {
        const items = await getChangedRows({ auth: context.auth, propsValue: context.propsValue, store: context.store });
        return items.slice(-5).reverse().map((item) => item.data);
    },
});

type ExcelAuthValue = AppConnectionValueForAuthProperty<typeof excelAuth>;

type UpdatedRowProps = {
    storageSource: string;
    siteId?: string;
    documentId?: string;
    workbookId: string;
    worksheetId: string;
    has_headers: boolean;
};
