import { Property } from '@activepieces/pieces-framework';

export const browserlessBatchScrape = {
    batchIdProp,
    parseBatchId,
};

function batchIdProp() {
    return Property.ShortText({
        displayName: 'Batch Job ID',
        description: 'The ID returned by Start Batch Scrape (starts with batch_).',
        required: true,
    });
}

function parseBatchId(value: unknown): string {
    const id = typeof value === 'string' ? value.trim() : '';
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(id)) {
        throw new Error('Batch Job ID may contain only letters, digits, - and _.');
    }
    return id;
}
