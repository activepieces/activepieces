import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { browserlessAgent } from '../common/agent';
import { browserlessAuth } from '../common/auth';
import { browserlessApi } from '../common/client';
import { browserlessBody } from '../common/props';
import { browserlessValues } from '../common/values';
import { browserlessOutputSchemas } from '../output-schemas';

export const listAgentRuns = createAction({
    auth: browserlessAuth,
    name: 'list_agent_runs',
    classification: 'SEARCH',
    displayName: 'List Agent Runs',
    description: 'List recent AI browser agent runs on your account with optional status filtering and pagination.',
    audience: 'both',
    aiMetadata: {
        description:
            'Lists agent runs on this Browserless account (GET /agent/run), newest first, with ID, status and timestamps. Optionally filter by status and paginate using next_cursor. Use to find a run ID or inspect recent agent jobs; use Get Agent Run to read a single run result. Read-only and safe to retry.',
        idempotent: true,
    },
    props: {
        status: Property.StaticDropdown({
            displayName: 'Status',
            description: 'Only list agent runs with this status.',
            required: false,
            options: {
                options: [
                    { label: 'Pending', value: 'pending' },
                    { label: 'Running', value: 'running' },
                    { label: 'Needs Human', value: 'needs_human' },
                    { label: 'Succeeded', value: 'succeeded' },
                    { label: 'Failed', value: 'failed' },
                    { label: 'Timed Out', value: 'timed_out' },
                    { label: 'Stopped', value: 'stopped' },
                    { label: 'Capped', value: 'capped' },
                ],
            },
        }),
        limit: Property.Number({
            displayName: 'Limit',
            description: 'Results per page (1 to 100). Empty: 20.',
            required: false,
        }),
        cursor: Property.ShortText({
            displayName: 'Next Cursor',
            description: 'Next Cursor from a previous run, to read the next page.',
            required: false,
        }),
    },
    outputSchema: browserlessOutputSchemas.listAgentRuns,
    async run(context) {
        const props = context.propsValue;
        const limit = browserlessBody.optionalNumber({ value: props.limit, label: 'Limit', min: 1, max: 100 });

        const response = await browserlessApi.request<unknown>({
            auth: context.auth.props,
            method: HttpMethod.GET,
            path: '/agent/run',
            query: {
                status: browserlessBody.nonEmpty(props.status) ? props.status : undefined,
                limit: limit === undefined ? undefined : Math.floor(limit),
                cursor: browserlessBody.nonEmpty(props.cursor) ? props.cursor.trim() : undefined,
            },
            timeoutMs: 60_000,
            operation: 'List Agent Runs',
        });

        const body = browserlessValues.record(response.body);
        const runs = Array.isArray(body['runs']) ? body['runs'].map(browserlessAgent.toSummary) : [];
        const nextCursor = browserlessValues.stringOrNull(body['nextCursor']);
        return {
            count: runs.length,
            has_more: nextCursor !== null && nextCursor !== '',
            next_cursor: nextCursor === '' ? null : nextCursor,
            runs,
        };
    },
});
