import {
    DedupeStrategy,
    Polling,
    pollingHelper,
} from '@activepieces/pieces-common';
import {
    AppConnectionValueForAuthProperty,
    OAuth2PropertyValue,
    TriggerStrategy,
    createTrigger,
} from '@activepieces/pieces-framework';
import { MAX_ROWS_PER_POLL, PollItem, salesforcePolling } from '../common/polling';
import { SalesforceRecord, salesforceUtils } from '../common/utils';
import { salesforceAuth } from '../..';
import { newCaseAttachmentTriggerOutputSchema } from '../output-schemas';

export const newCaseAttachment = createTrigger({
    auth: salesforceAuth,
    name: 'new_case_attachment',
    classification: 'READ',
    displayName: 'New Case Attachment',
    description: 'Fires when a new Attachment or a newly uploaded File is added to a Case. A File fires once per Case it is linked to.',
    aiMetadata: {
        description: 'Fires once when an attachment is added to any Case in Salesforce, covering both classic Attachments and modern Files (ContentDocumentLink). Each event represents one attachment and includes ParentId (the Case id), Name, ContentType, CreatedDate (when the Attachment or File was uploaded) and an attachment_type field of either "Classic" or "File". Detected by polling for Attachments and File uploads created since the last poll. A newly uploaded File fires once per Case it is linked to. These do not fire: uploading a new version of any File, re-sharing or renaming an attachment, and linking an existing File (from the Files library or another record) to a Case.',
    },
    outputSchema: newCaseAttachmentTriggerOutputSchema,
    props: {},
    sampleData: {
        "Id": "00P7Q000002XyA4UAK",
        "ParentId": "5007Q000006g75iQAA",
        "Name": "sample_attachment.txt",
        "ContentType": "text/plain",
        "CreatedDate": "2025-10-10T12:00:00.000Z",
        "attachment_type": "Classic"
    },
    type: TriggerStrategy.POLLING,
    async test(ctx) {
        return await pollingHelper.test(polling, ctx);
    },
    async onEnable(ctx) {
        const existing = await ctx.store.get<string[]>(SEEN_FILE_LINKS_KEY);
        if (!ctx.isRepublish || existing === null) {
            await ctx.store.put<string[]>(SEEN_FILE_LINKS_KEY, []);
        }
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
        const deadline = salesforcePolling.createDeadline();
        const sinceMs = lastFetchEpochMS === 0 ? 0 : await salesforcePolling.readScanSince({ store, lastFetchEpochMS });
        const classic = await salesforcePolling.fetchWindow({
            auth,
            store,
            object: 'Attachment',
            dateField: 'CreatedDate',
            filters: ["Parent.Type = 'Case'"],
            lastFetchEpochMS,
            sinceMs,
            deadline,
        });
        const classicWindowItems = classic.items.map((item) => ({
            epochMilliSeconds: item.epochMilliSeconds,
            data: { ...item.data, attachment_type: 'Classic' },
        }));

        if (lastFetchEpochMS === 0) {
            const fileItems = await fetchNewestFileLinks({ auth, deadline });
            return [...classicWindowItems, ...fileItems]
                .sort((a, b) => b.epochMilliSeconds - a.epochMilliSeconds)
                .slice(0, 5);
        }

        const seen = (await store.get<string[]>(SEEN_FILE_LINKS_KEY)) ?? [];
        const seenSet = new Set(seen);
        const versionScan = await salesforcePolling.scanWindow({
            auth,
            store,
            buildSecondSoql: ({ secondIso, afterId }) =>
                `SELECT Id, ContentDocumentId, CreatedDate FROM ContentVersion WHERE VersionNumber = '1' AND CreatedDate = ${secondIso}${afterId === undefined ? '' : ` AND Id > '${salesforceUtils.escapeSoqlValue(afterId)}'`} ORDER BY Id ASC LIMIT ${MAX_ROWS_PER_POLL + 1}`,
            buildSoql: ({ sinceIso, untilIso }) =>
                `SELECT Id, ContentDocumentId, CreatedDate FROM ContentVersion WHERE VersionNumber = '1' AND CreatedDate > ${sinceIso} AND CreatedDate < ${untilIso} ORDER BY CreatedDate ASC, Id ASC`,
            dateField: 'CreatedDate',
            sinceMs: classic.sinceMs,
            untilMs: classic.part.completeBefore,
            deadline,
            label: 'ContentVersion',
        });
        const settlement = salesforcePolling.settleScans({ parts: [classic.part, versionScan.part], lastFetchEpochMS });
        const classicItems = settlement.acceptItems({ part: classic.part, items: classicWindowItems });
        const versions = versionScan.records.filter((version) =>
            settlement.accepts({ part: versionScan.part, epoch: salesforcePolling.parseSalesforceDate(version['CreatedDate']) }),
        );
        const documentEpochs = toDocumentEpochs({
            versions,
            clampEpoch: (epoch) => settlement.emitEpoch({ part: versionScan.part, epoch }),
        });
        const links = await fetchFileLinks({ auth, documentIds: [...documentEpochs.keys()], deadline });
        const fileItems = links
            .map((link) => toFileItem({ link, documentEpochs }))
            .filter((item): item is PollItem => item !== null && !seenSet.has(String(item.data['Id'])));

        if (fileItems.length > 0) {
            const updated = [...seen, ...fileItems.map((item) => String(item.data['Id']))].slice(-MAX_SEEN_FILE_LINKS);
            await store.put<string[]>(SEEN_FILE_LINKS_KEY, updated);
        }
        await settlement.commit({ store });

        return [...classicItems, ...fileItems].sort((a, b) => a.epochMilliSeconds - b.epochMilliSeconds);
    },
};

async function fetchNewestFileLinks({ auth, deadline }: { auth: OAuth2PropertyValue; deadline: number }): Promise<PollItem[]> {
    const versions = await salesforcePolling.queryAllPagesOrThrow({
        auth,
        soql: "SELECT Id, ContentDocumentId, CreatedDate FROM ContentVersion WHERE VersionNumber = '1' ORDER BY CreatedDate DESC LIMIT 200",
        deadline,
    });
    const documentEpochs = toDocumentEpochs({ versions, clampEpoch: (epoch) => epoch });
    const links = await fetchFileLinks({ auth, documentIds: [...documentEpochs.keys()], deadline });
    return links
        .map((link) => toFileItem({ link, documentEpochs }))
        .filter((item): item is PollItem => item !== null);
}

async function fetchFileLinks({ auth, documentIds, deadline }: FetchFileLinksParams): Promise<SalesforceRecord[]> {
    const links: SalesforceRecord[] = [];
    for (let i = 0; i < documentIds.length; i += ID_CHUNK) {
        const list = documentIds
            .slice(i, i + ID_CHUNK)
            .map((id) => `'${salesforceUtils.escapeSoqlValue(id)}'`)
            .join(',');
        const records = await salesforcePolling.queryAllPagesOrThrow({
            auth,
            soql: `SELECT Id, LinkedEntityId, ContentDocumentId, IsDeleted, ShareType, Visibility, SystemModstamp, ContentDocument.Title, ContentDocument.FileExtension, ContentDocument.FileType, ContentDocument.ContentSize FROM ContentDocumentLink WHERE ContentDocumentId IN (${list})`,
            deadline,
        });
        links.push(...records.filter(isCaseLink));
    }
    return links;
}

function isCaseLink(link: SalesforceRecord): boolean {
    const entity = link['LinkedEntityId'];
    return typeof entity === 'string' && entity.startsWith(CASE_KEY_PREFIX);
}

function toDocumentEpochs({ versions, clampEpoch }: { versions: SalesforceRecord[]; clampEpoch: (epoch: number) => number }): Map<string, DocumentVersion> {
    const epochs = new Map<string, DocumentVersion>();
    for (const version of versions) {
        const documentId = version['ContentDocumentId'];
        const createdDate = version['CreatedDate'];
        const epoch = salesforcePolling.parseSalesforceDate(createdDate);
        const current = typeof documentId === 'string' ? epochs.get(documentId) : undefined;
        if (typeof documentId === 'string' && typeof createdDate === 'string' && !Number.isNaN(epoch) && (current === undefined || epoch > current.uploadEpoch)) {
            epochs.set(documentId, { epoch: clampEpoch(epoch), uploadEpoch: epoch, createdDate });
        }
    }
    return epochs;
}

function toFileItem({ link, documentEpochs }: { link: SalesforceRecord; documentEpochs: Map<string, DocumentVersion> }): PollItem | null {
    const documentId = link['ContentDocumentId'];
    const version = typeof documentId === 'string' ? documentEpochs.get(documentId) : undefined;
    if (version === undefined || typeof link['Id'] !== 'string') {
        return null;
    }
    const document = salesforceUtils.isRecord(link['ContentDocument']) ? link['ContentDocument'] : {};
    const title = typeof document['Title'] === 'string' ? document['Title'] : '';
    const extension = typeof document['FileExtension'] === 'string' ? document['FileExtension'] : '';
    return {
        epochMilliSeconds: version.epoch,
        data: {
            ...link,
            ParentId: link['LinkedEntityId'],
            Name: extension.length > 0 ? `${title}.${extension}` : title,
            ContentType: MIME_TYPES[extension.toLowerCase()] ?? 'application/octet-stream',
            CreatedDate: version.createdDate,
            attachment_type: 'File',
        },
    };
}

const SEEN_FILE_LINKS_KEY = 'seenFileLinkIds';
const MAX_SEEN_FILE_LINKS = 5_000;
const ID_CHUNK = 200;
const CASE_KEY_PREFIX = '500';
const MIME_TYPES: Record<string, string> = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    txt: 'text/plain',
    csv: 'text/csv',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    zip: 'application/zip',
    json: 'application/json',
    html: 'text/html',
};

type DocumentVersion = {
    epoch: number;
    uploadEpoch: number;
    createdDate: string;
};

type FetchFileLinksParams = {
    auth: OAuth2PropertyValue;
    documentIds: string[];
    deadline: number;
};
