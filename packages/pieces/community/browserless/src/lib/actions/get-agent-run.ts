import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { browserlessAgent } from '../common/agent';
import { browserlessAuth } from '../common/auth';
import { browserlessApi } from '../common/client';
import { browserlessBody, browserlessProps } from '../common/props';
import { browserlessValues } from '../common/values';
import { browserlessOutputSchemas } from '../output-schemas';

export const getAgentRun = createAction({
    auth: browserlessAuth,
    name: 'get_agent_run',
    classification: 'READ',
    displayName: 'Get Agent Run',
    description: 'Get the status, steps, final result, and optional page captures of an agent run.',
    audience: 'both',
    aiMetadata: {
        description:
            'Polls GET /agent/run/{id} for the status, progress steps, recorded browser actions, human handoff details, final data, and any requested page captures of a run started with Start Agent Run. Poll until status is succeeded, failed, timed_out, or stopped. If a screenshot capture is present it is stored as a file link. Read-only and safe to retry.',
        idempotent: true,
    },
    props: {
        runId: browserlessAgent.runIdProp(),
        maxCharacters: browserlessProps.maxCharacters({ advanced: true }),
    },
    outputSchema: browserlessOutputSchemas.getAgentRun,
    async run(context) {
        const runId = browserlessAgent.parseRunId(context.propsValue.runId);
        const max = browserlessBody.maxCharacters(context.propsValue.maxCharacters);

        const response = await browserlessApi.request<unknown>({
            auth: context.auth.props,
            method: HttpMethod.GET,
            path: `/agent/run/${encodeURIComponent(runId)}`,
            timeoutMs: 60_000,
            operation: 'Get Agent Run',
        });

        const body = browserlessValues.record(response.body);
        const htmlCapped = browserlessBody.cap({ text: browserlessValues.stringOrNull(body['html']), max });
        const markdownCapped = browserlessBody.cap({ text: browserlessValues.stringOrNull(body['markdown']), max });
        const screenshotFile = await browserlessValues.writeBase64File({
            files: context.files,
            value: body['screenshot'],
            fileName: `agent-run-${runId}.png`,
        });

        return {
            id: browserlessValues.stringOrNull(body['id']) ?? runId,
            status: browserlessValues.stringOrNull(body['status']),
            data: body['data'] ?? null,
            error: browserlessValues.stringOrNull(body['error']),
            human_request: body['humanRequest'] ?? null,
            steps: browserlessValues.stringList(body['steps']),
            actions: Array.isArray(body['actions']) ? body['actions'] : [],
            html: htmlCapped.text,
            markdown: markdownCapped.text,
            links: Array.isArray(body['links']) ? browserlessValues.stringList(body['links']) : null,
            screenshot_file: screenshotFile,
            format_errors: body['formatErrors'] ?? null,
            replay_error: browserlessValues.stringOrNull(body['replayError']),
            turns: Array.isArray(body['turns']) ? body['turns'] : [],
            truncated: htmlCapped.truncated || markdownCapped.truncated,
            created_at: browserlessValues.stringOrNull(body['created_at']),
            completed_at: browserlessValues.stringOrNull(body['completed_at']),
            expires_at: browserlessValues.stringOrNull(body['expires_at']),
        };
    },
});
