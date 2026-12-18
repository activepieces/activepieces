import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { browserlessAuth } from '../common/auth';
import { browserlessBatchScrape } from '../common/batch-scrape';
import { BrowserlessApiError, browserlessApi } from '../common/client';
import { browserlessValues } from '../common/values';
import { browserlessOutputSchemas } from '../output-schemas';

export const cancelBatchScrape = createAction({
    auth: browserlessAuth,
    name: 'cancel_batch_scrape',
    classification: 'DESTRUCTIVE',
    displayName: 'Cancel Batch Scrape',
    description: 'Stop a running batch scrape job. Pages already scraped stay available.',
    audience: 'both',
    aiMetadata: {
        description:
            'Stops a running batch scrape job via DELETE /batch-scrape/{id} so no more pages are scraped or billed; pages already finished stay readable with Get Batch Scrape Results until expiry. A cancelled job cannot be resumed. If the job already finished (409), it reports cancelled=false with the final status instead of failing, so retrying is safe.',
        idempotent: true,
    },
    props: {
        batchId: browserlessBatchScrape.batchIdProp(),
    },
    outputSchema: browserlessOutputSchemas.cancelBatchScrape,
    async run(context) {
        const batchId = browserlessBatchScrape.parseBatchId(context.propsValue.batchId);
        try {
            const response = await browserlessApi.request<unknown>({
                auth: context.auth.props,
                method: HttpMethod.DELETE,
                path: `/batch-scrape/${encodeURIComponent(batchId)}`,
                timeoutMs: 60_000,
                operation: 'Cancel Batch Scrape',
            });
            const body = browserlessValues.record(response.body);
            return {
                batch_id: batchId,
                cancelled: true,
                status: browserlessValues.stringOrNull(body['status']) ?? 'cancelled',
                message: null,
            };
        } catch (error) {
            if (error instanceof BrowserlessApiError && error.status === 409) {
                const body = browserlessValues.record(error.responseBody);
                return {
                    batch_id: batchId,
                    cancelled: false,
                    status: browserlessValues.stringOrNull(body['status']),
                    message: browserlessValues.stringOrNull(body['message']) ?? 'The batch scrape job had already finished.',
                };
            }
            throw error;
        }
    },
});
