import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { browserlessAuth } from '../common/auth';
import { browserlessBatchScrape } from '../common/batch-scrape';
import { browserlessApi } from '../common/client';
import { browserlessCrawl } from '../common/crawl';
import { browserlessBody } from '../common/props';
import { browserlessValues } from '../common/values';
import { browserlessOutputSchemas } from '../output-schemas';

export const getBatchScrape = createAction({
    auth: browserlessAuth,
    name: 'get_batch_scrape',
    classification: 'READ',
    displayName: 'Get Batch Scrape Results',
    description: 'Get a batch scrape job status, progress counters, and a page of scraped URLs.',
    audience: 'both',
    aiMetadata: {
        description:
            'Polls GET /batch-scrape/{id} for the status and progress counters of a job started with Start Batch Scrape, plus one paginated batch of scraped pages with temporary 1-hour content links. Poll again while status is in-progress; when has_more is true pass next_skip as Skip Pages to read the next page. Read-only and safe to retry.',
        idempotent: true,
    },
    props: {
        batchId: browserlessBatchScrape.batchIdProp(),
        skip: Property.Number({
            displayName: 'Skip Pages',
            description: 'Pages to skip; use Next Skip from the previous run.',
            required: false,
        }),
    },
    outputSchema: browserlessOutputSchemas.getBatchScrape,
    async run(context) {
        const batchId = browserlessBatchScrape.parseBatchId(context.propsValue.batchId);
        const skip = browserlessBody.optionalNumber({ value: context.propsValue.skip, label: 'Skip Pages', min: 0 });

        const response = await browserlessApi.request<unknown>({
            auth: context.auth.props,
            method: HttpMethod.GET,
            path: `/batch-scrape/${encodeURIComponent(batchId)}`,
            query: { skip: skip === undefined ? undefined : Math.floor(skip) },
            timeoutMs: 60_000,
            operation: 'Get Batch Scrape Results',
        });

        const body = browserlessValues.record(response.body);
        const pages = Array.isArray(body['data']) ? body['data'].map(browserlessCrawl.toPage) : [];
        const next = browserlessValues.stringOrNull(body['next']);
        const nextSkip = readSkip(next);
        return {
            batch_id: batchId,
            status: browserlessValues.stringOrNull(body['status']),
            total: browserlessValues.numberOrNull(body['total']),
            completed: browserlessValues.numberOrNull(body['completed']),
            failed: browserlessValues.numberOrNull(body['failed']),
            expires_at: browserlessValues.stringOrNull(body['expiresAt']),
            skip: skip === undefined ? 0 : Math.floor(skip),
            page_count: pages.length,
            has_more: nextSkip !== null,
            next_skip: nextSkip,
            pages,
        };
    },
});

function readSkip(next: string | null): number | null {
    if (next === null || next === '') {
        return null;
    }
    const match = /[?&]skip=(\d+)/.exec(next);
    return match ? Number(match[1]) : null;
}
