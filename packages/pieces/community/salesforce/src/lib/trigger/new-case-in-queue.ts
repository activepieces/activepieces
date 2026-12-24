import { DedupeStrategy, Polling, pollingHelper } from '@activepieces/pieces-common';
import {
    AppConnectionValueForAuthProperty,
    OAuth2PropertyValue,
    TriggerStrategy,
    createTrigger,
} from '@activepieces/pieces-framework';
import { salesforcesCommon } from '../common';
import { MAX_ROWS_PER_POLL, salesforcePolling } from '../common/polling';
import { SalesforceRecord, salesforceUtils } from '../common/utils';
import { salesforceAuth } from '../..';
import { newCaseTriggerOutputSchema } from '../output-schemas';

export const newCaseCreatedTrigger = createTrigger({
    auth: salesforceAuth,
    name: 'new_case',
    classification: 'READ',
    displayName: 'New Case in Queue',
    description: 'Fires when a case is assigned to the chosen queue.',
    aiMetadata: {
        description: 'Fires when a Case becomes owned by the selected Salesforce queue, whether assigned at creation by an Assignment Rule or moved into the queue later via an owner change. Each event emits all fields of the Case. Detected by polling CaseHistory owner changes into the queue and newly created Cases whose first owner was the queue (from their earliest owner change, or their current owner when they have none) since the last poll, including Cases an Assignment Rule put in the queue that an agent took before the next poll. A Case that enters the queue more than once between two polls runs once. The queue id may be given in its 15- or 18-character form.',
    },
    outputSchema: newCaseTriggerOutputSchema,
    props: {
        caseQueueId: salesforcesCommon.caseQueueId,
    },
    sampleData: {
        Id: '5005g00000QwErTAAZ',
        CaseNumber: '00001027',
        Subject: 'Cannot log in to the customer portal',
        Description: 'The password reset email never arrives.',
        Status: 'New',
        Priority: 'High',
        Origin: 'Email',
        Type: 'Problem',
        Reason: null,
        IsClosed: false,
        IsEscalated: false,
        ClosedDate: null,
        AccountId: '0015g00000AbCdEAAZ',
        ContactId: '0035g00000AbCdEAAZ',
        ContactEmail: 'jane.doe@example.com',
        ContactPhone: '+1 415 555 0100',
        ParentId: null,
        SuppliedName: null,
        SuppliedEmail: null,
        SuppliedPhone: null,
        SuppliedCompany: null,
        OwnerId: '00G5g000004XyZaEAK',
        CreatedById: '0055g00000AbCdEAAZ',
        CreatedDate: '2026-12-01T09:15:00.000+0000',
        LastModifiedById: '0055g00000AbCdEAAZ',
        LastModifiedDate: '2026-12-01T09:20:00.000+0000',
        SystemModstamp: '2026-12-01T09:20:00.000+0000',
        IsDeleted: false,
    },
    type: TriggerStrategy.POLLING,
    async test(ctx) {
        return pollingHelper.test(polling, ctx);
    },
    async onEnable(ctx) {
        await salesforcePolling.resetScanCursor({ store: ctx.store, isRepublish: ctx.isRepublish });
        return pollingHelper.onEnable(polling, ctx);
    },
    async onDisable(ctx) {
        return pollingHelper.onDisable(polling, ctx);
    },
    async run(ctx) {
        return pollingHelper.poll(polling, ctx);
    },
});

const polling: Polling<
    AppConnectionValueForAuthProperty<typeof salesforceAuth>,
    { caseQueueId: string }
> = {
    strategy: DedupeStrategy.TIMEBASED,
    items: async ({ auth, store, lastFetchEpochMS, propsValue }) => {
        const queueId = salesforceUtils.normalizeSalesforceId(
            salesforceUtils.assertId({ value: propsValue.caseQueueId ?? '', fieldName: 'Case Queue' }),
        );
        const deadline = salesforcePolling.createDeadline();
        if (lastFetchEpochMS === 0) {
            return fetchSample({ auth, queueId, deadline });
        }

        const sinceMs = await salesforcePolling.readScanSince({ store, lastFetchEpochMS });
        const { untilMs: windowUntilMs } = salesforcePolling.pollWindow({ lastFetchEpochMS });
        const historyScan = await salesforcePolling.scanWindow({
            auth,
            store,
            buildSecondSoql: ({ secondIso, afterId }) =>
                `SELECT Id, CaseId, CreatedDate, Field, DataType, OldValue, NewValue FROM CaseHistory WHERE Field IN (${OWNER_FIELDS}) AND CreatedDate = ${secondIso}${afterClause({ afterId })} ORDER BY Id ASC LIMIT ${MAX_ROWS_PER_POLL + 1}`,
            buildSoql: ({ sinceIso, untilIso }) =>
                `SELECT CaseId, CreatedDate, Field, DataType, OldValue, NewValue FROM CaseHistory WHERE Field IN (${OWNER_FIELDS}) AND CreatedDate > ${sinceIso} AND CreatedDate < ${untilIso} ORDER BY CreatedDate ASC`,
            dateField: 'CreatedDate',
            sinceMs,
            untilMs: windowUntilMs,
            deadline,
            label: 'CaseHistory',
        });
        const directScan = await salesforcePolling.scanWindow({
            auth,
            store,
            buildSecondSoql: ({ secondIso, afterId }) =>
                `SELECT Id, CreatedDate, OwnerId FROM Case WHERE CreatedDate = ${secondIso}${afterClause({ afterId })} ORDER BY Id ASC LIMIT ${MAX_ROWS_PER_POLL + 1}`,
            buildSoql: ({ sinceIso, untilIso }) =>
                `SELECT Id, CreatedDate, OwnerId FROM Case WHERE CreatedDate > ${sinceIso} AND CreatedDate < ${untilIso} ORDER BY CreatedDate ASC, Id ASC`,
            dateField: 'CreatedDate',
            sinceMs,
            untilMs: historyScan.part.completeBefore,
            deadline,
            label: 'Case',
        });
        const settlement = salesforcePolling.settleScans({ parts: [historyScan.part, directScan.part], lastFetchEpochMS });
        const acceptedDirect = directScan.records.filter((row) =>
            settlement.accepts({ part: directScan.part, epoch: salesforcePolling.parseSalesforceDate(row['CreatedDate']) }),
        );
        const startedInQueue = await findCasesStartedInQueue({
            auth,
            queueId,
            cases: acceptedDirect.flatMap((row) => (typeof row['Id'] === 'string' ? [{ id: row['Id'], ownerId: row['OwnerId'] }] : [])),
            deadline,
        });
        const directRecords = acceptedDirect.filter((row) => typeof row['Id'] === 'string' && startedInQueue.has(row['Id']));
        const historyRecords = historyScan.records.filter((row) =>
            settlement.accepts({ part: historyScan.part, epoch: salesforcePolling.parseSalesforceDate(row['CreatedDate']) }),
        );

        const entries: QueueEntry[] = [];
        for (const row of historyRecords) {
            const caseId = row['CaseId'];
            const epoch = salesforcePolling.parseSalesforceDate(row['CreatedDate']);
            if (typeof caseId === 'string' && !Number.isNaN(epoch) && isIdRow(row) && salesforceUtils.sameSalesforceId({ a: row['NewValue'], b: queueId })) {
                entries.push({ caseId, epoch: settlement.emitEpoch({ part: historyScan.part, epoch }) });
            }
        }
        for (const row of directRecords) {
            const epoch = salesforcePolling.parseSalesforceDate(row['CreatedDate']);
            if (typeof row['Id'] === 'string' && !Number.isNaN(epoch)) {
                entries.push({ caseId: row['Id'], epoch: settlement.emitEpoch({ part: directScan.part, epoch }) });
            }
        }

        const ids = [...new Set(entries.map((entry) => entry.caseId))];
        if (ids.length === 0) {
            await settlement.commit({ store });
            return [];
        }
        const cases = await salesforcePolling.fetchRecordsByIds({ auth, object: 'Case', ids, deadline });
        await settlement.commit({ store });
        return toLatestPerCase({ entries, cases }).sort((a, b) => a.epochMilliSeconds - b.epochMilliSeconds);
    },
};

async function fetchSample({ auth, queueId, deadline }: { auth: OAuth2PropertyValue; queueId: string; deadline: number }) {
    const escapedQueue = salesforceUtils.escapeSoqlValue(queueId);
    const { records: historyRecords } = await salesforcePolling.querySalesforceAllPages({
        auth,
        soql: `SELECT CaseId, CreatedDate, Field, DataType, OldValue, NewValue FROM CaseHistory WHERE Field IN (${OWNER_FIELDS}) ORDER BY CreatedDate DESC LIMIT ${SAMPLE_HISTORY_LIMIT}`,
        deadline,
        stopWhen: (rows) => countQueueEntries({ rows, queueId }) >= SAMPLE_SIZE,
    });
    const directRecords = await salesforcePolling.queryAllPagesOrThrow({
        auth,
        soql: `SELECT Id, CreatedDate FROM Case WHERE OwnerId = '${escapedQueue}' ORDER BY CreatedDate DESC LIMIT ${SAMPLE_SIZE}`,
        deadline,
    });
    const entries: QueueEntry[] = [
        ...historyRecords
            .filter((row) => isIdRow(row) && salesforceUtils.sameSalesforceId({ a: row['NewValue'], b: queueId }))
            .map((row) => ({ caseId: row['CaseId'], epoch: salesforcePolling.parseSalesforceDate(row['CreatedDate']) })),
        ...directRecords.map((row) => ({ caseId: row['Id'], epoch: salesforcePolling.parseSalesforceDate(row['CreatedDate']) })),
    ].filter((entry): entry is QueueEntry => typeof entry.caseId === 'string' && !Number.isNaN(entry.epoch));
    const newest = new Map<string, number>();
    for (const entry of entries) {
        newest.set(entry.caseId, Math.max(newest.get(entry.caseId) ?? entry.epoch, entry.epoch));
    }
    const ids = [...newest.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, SAMPLE_SIZE)
        .map(([caseId]) => caseId);
    if (ids.length === 0) {
        return [];
    }
    const cases = await salesforcePolling.fetchRecordsByIds({ auth, object: 'Case', ids, deadline });
    return toLatestPerCase({ entries, cases }).sort((a, b) => b.epochMilliSeconds - a.epochMilliSeconds);
}

function countQueueEntries({ rows, queueId }: { rows: SalesforceRecord[]; queueId: string }): number {
    return new Set(
        rows
            .filter((row) => isIdRow(row) && salesforceUtils.sameSalesforceId({ a: row['NewValue'], b: queueId }))
            .map((row) => row['CaseId']),
    ).size;
}

async function findCasesStartedInQueue({ auth, queueId, cases, deadline }: FindStartedParams): Promise<Set<string>> {
    const caseIds = cases.map((candidate) => candidate.id);
    const wanted = new Set(caseIds);
    const earliest = new Map<string, { epoch: number; rowId: string; oldValue: unknown }>();
    for (let i = 0; i < caseIds.length; i += CASE_ID_CHUNK) {
        const list = caseIds
            .slice(i, i + CASE_ID_CHUNK)
            .map((id) => `'${salesforceUtils.escapeSoqlValue(id)}'`)
            .join(',');
        const rows = await salesforcePolling.queryAllPagesOrThrow({
            auth,
            soql: `SELECT Id, CaseId, CreatedDate, Field, DataType, OldValue, NewValue FROM CaseHistory WHERE Field IN (${OWNER_FIELDS}) AND CaseId IN (${list}) ORDER BY CreatedDate ASC, Id ASC`,
            deadline,
        });
        for (const row of rows) {
            const caseId = row['CaseId'];
            const epoch = salesforcePolling.parseSalesforceDate(row['CreatedDate']);
            const rowId = typeof row['Id'] === 'string' ? row['Id'] : '';
            const current = typeof caseId === 'string' ? earliest.get(caseId) : undefined;
            const isEarlier = current === undefined || epoch < current.epoch || (epoch === current.epoch && rowId < current.rowId);
            if (typeof caseId === 'string' && wanted.has(caseId) && isIdRow(row) && salesforceUtils.isSalesforceId(row['NewValue']) && !Number.isNaN(epoch) && isEarlier) {
                earliest.set(caseId, { epoch, rowId, oldValue: row['OldValue'] });
            }
        }
    }
    const started = new Set<string>();
    for (const candidate of cases) {
        const first = earliest.get(candidate.id);
        const initialOwner = first === undefined ? candidate.ownerId : first.oldValue;
        if (salesforceUtils.sameSalesforceId({ a: initialOwner, b: queueId })) {
            started.add(candidate.id);
        }
    }
    return started;
}

function afterClause({ afterId }: { afterId: string | undefined }): string {
    return afterId === undefined ? '' : ` AND Id > '${salesforceUtils.escapeSoqlValue(afterId)}'`;
}

function isIdRow(row: SalesforceRecord): boolean {
    const dataType = row['DataType'];
    return dataType === undefined || dataType === null || dataType === 'EntityId';
}

function toLatestPerCase({ entries, cases }: { entries: QueueEntry[]; cases: Map<string, SalesforceRecord> }) {
    const latest = new Map<string, number>();
    for (const entry of entries) {
        latest.set(entry.caseId, Math.max(latest.get(entry.caseId) ?? entry.epoch, entry.epoch));
    }
    const items: { epochMilliSeconds: number; data: SalesforceRecord }[] = [];
    for (const [caseId, epoch] of latest) {
        const record = cases.get(caseId);
        if (record !== undefined) {
            items.push({ epochMilliSeconds: epoch, data: record });
        }
    }
    return items;
}

const OWNER_FIELDS = "'Owner','ownerAssignment','ownerAccepted'";
const SAMPLE_SIZE = 5;
const CASE_ID_CHUNK = 200;
const SAMPLE_HISTORY_LIMIT = 20_000;

type FindStartedParams = {
    auth: OAuth2PropertyValue;
    queueId: string;
    cases: { id: string; ownerId: unknown }[];
    deadline: number;
};

type QueueEntry = {
    caseId: string;
    epoch: number;
};
