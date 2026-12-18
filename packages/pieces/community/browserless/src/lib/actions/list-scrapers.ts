import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { browserlessAuth } from '../common/auth';
import { browserlessApi } from '../common/client';
import { browserlessValues } from '../common/values';
import { browserlessOutputSchemas } from '../output-schemas';

export const listScrapers = createAction({
    auth: browserlessAuth,
    name: 'list_scrapers',
    classification: 'SEARCH',
    displayName: 'List Predefined Scrapers',
    description: 'Discover available predefined scrapers, their API names, hostnames, and fixed unit pricing (free, Beta).',
    audience: 'both',
    aiMetadata: {
        description:
            'Calls GET /scrapers (free and unmetered, Beta, Cloud plans only) to list all available predefined scrapers such as zillow (search, property) and google (search, goto), along with supported hostnames, unit pricing, and output schemas. Use before Run Predefined Scraper to check valid scraper and API names. Read-only and safe to retry.',
        idempotent: true,
    },
    props: {},
    outputSchema: browserlessOutputSchemas.listScrapers,
    async run(context) {
        const response = await browserlessApi.request<unknown>({
            auth: context.auth.props,
            method: HttpMethod.GET,
            path: '/scrapers',
            timeoutMs: 60_000,
            operation: 'List Predefined Scrapers',
        });

        const body = browserlessValues.record(response.body);
        const scrapers = Array.isArray(body['scrapers']) ? body['scrapers'] : [];
        return {
            version: browserlessValues.stringOrNull(body['version']),
            count: scrapers.length,
            scrapers,
        };
    },
});
