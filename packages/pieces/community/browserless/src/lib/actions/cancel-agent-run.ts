import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { browserlessAgent } from '../common/agent';
import { browserlessAuth } from '../common/auth';
import { BrowserlessApiError, browserlessApi } from '../common/client';
import { browserlessValues } from '../common/values';
import { browserlessOutputSchemas } from '../output-schemas';

export const cancelAgentRun = createAction({
    auth: browserlessAuth,
    name: 'cancel_agent_run',
    classification: 'DESTRUCTIVE',
    displayName: 'Cancel or Delete Agent Run',
    description: 'Cancel an active agent run or permanently delete a finished agent run.',
    audience: 'both',
    aiMetadata: {
        description:
            'Sends DELETE /agent/run/{id}. If the run is pending, running, or paused for human input, its work is aborted and it moves to stopped. If the run has already finished, it and its stored results are permanently deleted. If the run reached a terminal state mid-cancel (409), it reports cancelled=false with the final status instead of failing.',
        idempotent: true,
    },
    props: {
        runId: browserlessAgent.runIdProp(),
    },
    outputSchema: browserlessOutputSchemas.cancelAgentRun,
    async run(context) {
        const runId = browserlessAgent.parseRunId(context.propsValue.runId);
        try {
            const response = await browserlessApi.request<unknown>({
                auth: context.auth.props,
                method: HttpMethod.DELETE,
                path: `/agent/run/${encodeURIComponent(runId)}`,
                timeoutMs: 60_000,
                operation: 'Cancel or Delete Agent Run',
            });
            const body = browserlessValues.record(response.body);
            const status = browserlessValues.stringOrNull(body['status']);
            const deleted = browserlessValues.booleanOrNull(body['deleted']) ?? (status === 'deleted' || status === null);
            return {
                run_id: runId,
                cancelled: status === 'stopped' || status === 'cancelled' || !deleted,
                deleted,
                status: status ?? (deleted ? 'deleted' : 'stopped'),
                message: browserlessValues.stringOrNull(body['message']),
            };
        } catch (error) {
            if (error instanceof BrowserlessApiError && error.status === 409) {
                const body = browserlessValues.record(error.responseBody);
                return {
                    run_id: runId,
                    cancelled: false,
                    deleted: false,
                    status: browserlessValues.stringOrNull(body['status']),
                    message: browserlessValues.stringOrNull(body['message']) ?? 'The agent run had already finished.',
                };
            }
            throw error;
        }
    },
});
