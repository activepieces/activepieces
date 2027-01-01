import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { browserlessAuth } from '../common/auth';
import { browserlessApi } from '../common/client';
import { browserlessBody, browserlessProps } from '../common/props';
import { browserlessValues } from '../common/values';
import { browserlessOutputSchemas } from '../output-schemas';

export const startAgentRun = createAction({
    auth: browserlessAuth,
    name: 'start_agent_run',
    classification: 'WRITE',
    displayName: 'Start Agent Run',
    description: 'Start a managed AI browser agent to complete a task described in plain English (Beta, Cloud plans).',
    propertyGroups: [
        { key: 'task', display: 'section', label: 'Task', icon: 'send', props: ['query', 'startUrl', 'allowedDomains', 'maxSteps'] },
        { key: 'output', display: 'section', label: 'Output & Captures', icon: 'file', props: ['responseSchema', 'formats', 'onHumanNeeded'] },
        { key: 'session', display: 'section', label: 'Browser & Webhook', icon: 'settings', props: ['proxy', 'proxyCountry', 'stealth', 'solveCaptchas', 'replay', 'timeout', 'webhookUrl', 'webhookEvents'] },
    ],
    audience: 'both',
    aiMetadata: {
        description:
            'Starts an asynchronous managed AI browser agent (POST /agent/run, Beta, Cloud plans only) that plans and executes browser steps to complete a plain-English task and returns a run_ ID right away. Poll Get Agent Run with that ID until status is succeeded, failed, timed_out, or stopped. The agent can click, type and submit forms on live sites, so each call can change remote state and incurs billing; do not retry blindly.',
        idempotent: false,
    },
    props: {
        query: Property.LongText({
            displayName: 'Task Query',
            description: 'Plain-English instructions for the browser agent (at least 10 characters).',
            required: true,
        }),
        startUrl: browserlessProps.url({
            required: false,
            description: 'Optional first URL for the agent to navigate to.',
        }),
        allowedDomains: Property.Array({
            displayName: 'Allowed Domains',
            description: 'Optional domain allowlist restricting where the agent may navigate (e.g. browserless.io).',
            required: false,
        }),
        maxSteps: Property.Number({
            displayName: 'Maximum Steps',
            description: 'Soft cap on browser tool calls (1 to 90). Empty: 60.',
            required: false,
        }),
        responseSchema: Property.Json({
            displayName: 'Response JSON Schema',
            description: 'Optional JSON Schema to shape the agent final answer (best-effort).',
            required: false,
        }),
        formats: Property.StaticMultiSelectDropdown({
            displayName: 'Page Captures',
            description: 'Optional captures of the agent final tab when the run ends.',
            required: false,
            options: {
                options: [
                    { label: 'Markdown', value: 'markdown' },
                    { label: 'HTML', value: 'html' },
                    { label: 'Links', value: 'links' },
                    { label: 'Screenshot (PNG)', value: 'screenshot' },
                ],
            },
        }),
        onHumanNeeded: Property.StaticDropdown({
            displayName: 'When Human Input Is Needed',
            description: 'Pause for human handoff on login walls or MFA, or fail immediately. Empty: Fail.',
            required: false,
            options: {
                options: [
                    { label: 'Fail', value: 'fail' },
                    { label: 'Pause for Human Handoff', value: 'pause' },
                ],
            },
        }),
        proxy: browserlessProps.proxy({
            description: 'Route the agent browser session through a Browserless proxy.',
            advanced: true,
        }),
        proxyCountry: Property.ShortText({
            displayName: 'Proxy Country',
            description: 'Two-letter ISO country code for proxy exit (e.g. US). Used with Proxy.',
            required: false,
            advanced: true,
        }),
        stealth: Property.Checkbox({
            displayName: 'Stealth Mode',
            description: 'Run the agent browser session with anti-bot-detection stealth mode.',
            required: false,
            defaultValue: false,
            advanced: true,
        }),
        solveCaptchas: Property.Checkbox({
            displayName: 'Solve CAPTCHAs',
            description: 'Instruct the agent to use its CAPTCHA-solving tool when it encounters one.',
            required: false,
            defaultValue: false,
            advanced: true,
        }),
        replay: Property.Checkbox({
            displayName: 'Record Session Replay',
            description: 'Record the run as a session replay in your Browserless dashboard.',
            required: false,
            defaultValue: false,
            advanced: true,
        }),
        timeout: Property.Number({
            displayName: 'Timeout (ms)',
            description: 'Per-turn timeout in milliseconds (10000 to 900000). Empty: 900000.',
            required: false,
            advanced: true,
        }),
        webhookUrl: Property.ShortText({
            displayName: 'Webhook URL',
            description: 'Optional HTTPS URL to receive run notifications.',
            placeholder: 'https://your-server.com/webhook',
            required: false,
            advanced: true,
        }),
        webhookEvents: Property.StaticMultiSelectDropdown({
            displayName: 'Webhook Events',
            description: 'Which run events to send to the webhook URL.',
            required: false,
            advanced: true,
            options: {
                options: [
                    { label: 'Succeeded', value: 'succeeded' },
                    { label: 'Failed', value: 'failed' },
                    { label: 'Needs Human', value: 'needs_human' },
                ],
            },
        }),
    },
    outputSchema: browserlessOutputSchemas.startAgentRun,
    async run(context) {
        const props = context.propsValue;
        const query = typeof props.query === 'string' ? props.query.trim() : '';
        if (query.length < 10) {
            throw new Error('Task Query must be at least 10 characters.');
        }

        const startUrl = browserlessBody.nonEmpty(props.startUrl)
            ? browserlessBody.httpUrl({ value: props.startUrl, label: 'Start URL' })
            : undefined;
        const allowedDomains = browserlessBody.textList(props.allowedDomains);
        const maxSteps = browserlessBody.optionalNumber({ value: props.maxSteps, label: 'Maximum Steps', min: 1, max: 90 });
        const timeout = browserlessBody.optionalNumber({ value: props.timeout, label: 'Timeout', min: 10_000, max: 900_000 });
        const formats = browserlessBody.textList(props.formats);
        const responseSchema = parseJsonObject({ value: props.responseSchema, label: 'Response JSON Schema' });
        const webhook = buildWebhook({ url: props.webhookUrl, events: props.webhookEvents });

        const response = await browserlessApi.request<unknown>({
            auth: context.auth.props,
            method: HttpMethod.POST,
            path: '/agent/run',
            body: {
                query,
                ...(startUrl !== undefined ? { startUrl } : {}),
                ...(allowedDomains.length > 0 ? { allowedDomains } : {}),
                ...(maxSteps !== undefined ? { maxSteps: Math.floor(maxSteps) } : {}),
                ...(responseSchema !== undefined ? { responseSchema } : {}),
                ...(formats.length > 0 ? { formats } : {}),
                ...(browserlessBody.nonEmpty(props.onHumanNeeded) ? { onHumanNeeded: props.onHumanNeeded } : {}),
                ...(timeout !== undefined ? { timeout: Math.floor(timeout) } : {}),
                ...(browserlessBody.nonEmpty(props.proxy) ? { proxy: props.proxy } : {}),
                ...(browserlessBody.nonEmpty(props.proxyCountry) ? { proxyCountry: props.proxyCountry.trim().toUpperCase() } : {}),
                ...(props.stealth === true ? { stealth: true } : {}),
                ...(props.solveCaptchas === true ? { solveCaptchas: true } : {}),
                ...(props.replay === true ? { replay: true } : {}),
                ...(webhook !== undefined ? { webhook } : {}),
            },
            timeoutMs: 60_000,
            operation: 'Start Agent Run',
        });

        const body = browserlessValues.record(response.body);
        return {
            run_id: browserlessValues.stringOrNull(body['id']),
            status: browserlessValues.stringOrNull(body['status']) ?? 'pending',
        };
    },
});

function parseJsonObject({ value, label }: { value: unknown; label: string }): Record<string, unknown> | undefined {
    if (value === undefined || value === null || value === '') {
        return undefined;
    }
    if (typeof value === 'string') {
        try {
            const parsed: unknown = JSON.parse(value);
            if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
                return parsed as Record<string, unknown>;
            }
        } catch {
            throw new Error(`${label} must be a valid JSON object.`);
        }
        throw new Error(`${label} must be a JSON object.`);
    }
    if (typeof value === 'object' && !Array.isArray(value)) {
        const obj = value as Record<string, unknown>;
        return Object.keys(obj).length > 0 ? obj : undefined;
    }
    throw new Error(`${label} must be a JSON object.`);
}

function buildWebhook({ url, events }: { url: unknown; events: unknown }): { url: string; events?: string[] } | undefined {
    if (!browserlessBody.nonEmpty(typeof url === 'string' ? url : undefined)) {
        return undefined;
    }
    const webhookUrl = browserlessBody.httpUrl({ value: url, label: 'Webhook URL' });
    if (!webhookUrl.startsWith('https://')) {
        throw new Error('Webhook URL must use https://.');
    }
    const eventList = browserlessBody.textList(events);
    return eventList.length > 0 ? { url: webhookUrl, events: eventList } : { url: webhookUrl };
}
