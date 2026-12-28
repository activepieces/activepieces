import {
    AppConnectionType,
    AppConnectionValueForAuthProperty,
    InputPropertyMap,
    StaticPropsValue,
    Store,
    TriggerStrategy,
    createMockActionContext,
    createMockPollingTriggerContext,
} from '@activepieces/pieces-framework'
import { salesforceAuth } from '../../src'

export const DEFAULT_INSTANCE_URL = 'https://acme.my.salesforce.com'

export function salesforceTestAuth({ instanceUrl }: { instanceUrl: string }): AppConnectionValueForAuthProperty<typeof salesforceAuth> {
    return {
        type: AppConnectionType.OAUTH2,
        access_token: 'token',
        refresh_token: 'refresh',
        client_id: 'client',
        client_secret: 'secret',
        redirect_url: '',
        token_type: 'Bearer',
        token_url: '',
        scope: '',
        claimed_at: 0,
        data: { instance_url: instanceUrl },
        props: { environment: 'login' },
    }
}

export function memoryStore(): Store & { has: (key: string) => boolean } {
    const data = new Map<string, string>()
    return {
        has: (key: string) => data.has(key),
        put: async <T>(key: string, value: T): Promise<T> => {
            data.set(key, JSON.stringify(value))
            return value
        },
        get: async <T>(key: string): Promise<T | null> => {
            const raw = data.get(key)
            return raw === undefined ? null : JSON.parse(raw)
        },
        delete: async (key: string): Promise<void> => {
            data.delete(key)
        },
    }
}

export function pollingContext<P extends InputPropertyMap>({ propsValue, store, instanceUrl, isRepublish }: PollingContextParams<P>) {
    return {
        ...createMockPollingTriggerContext<P>({ propsValue }),
        auth: salesforceTestAuth({ instanceUrl: instanceUrl ?? DEFAULT_INSTANCE_URL }),
        store,
        isRepublish: isRepublish ?? false,
        files: createMockActionContext({ propsValue: {} }).files,
    }
}

export function webhookContext<P extends InputPropertyMap>({ propsValue, body }: WebhookContextParams<P>) {
    return {
        ...createMockPollingTriggerContext<P>({ propsValue }),
        auth: salesforceTestAuth({ instanceUrl: DEFAULT_INSTANCE_URL }),
        files: createMockActionContext({ propsValue: {} }).files,
        webhookUrl: 'https://ap.example.com/api/v1/webhooks/flow',
        payload: { method: 'POST', headers: {}, queryParams: {}, body },
    }
}

export function pollingTrigger<T extends { type: TriggerStrategy }>(trigger: T): Extract<T, { type: TriggerStrategy.POLLING }> {
    if (isPolling(trigger)) {
        return trigger
    }
    throw new Error('expected a polling trigger')
}

export function webhookTrigger<T extends { type: TriggerStrategy }>(trigger: T): Extract<T, { type: TriggerStrategy.WEBHOOK }> {
    if (isWebhook(trigger)) {
        return trigger
    }
    throw new Error('expected a webhook trigger')
}

export function idsOf({ rows }: { rows: unknown[] }): string[] {
    return rows.map((row) => String(isObject(row) ? row['Id'] : undefined))
}

export function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPolling<T extends { type: TriggerStrategy }>(trigger: T): trigger is Extract<T, { type: TriggerStrategy.POLLING }> {
    return trigger.type === TriggerStrategy.POLLING
}

function isWebhook<T extends { type: TriggerStrategy }>(trigger: T): trigger is Extract<T, { type: TriggerStrategy.WEBHOOK }> {
    return trigger.type === TriggerStrategy.WEBHOOK
}


type PollingContextParams<P extends InputPropertyMap> = {
    propsValue: StaticPropsValue<P>
    store: Store
    instanceUrl?: string
    isRepublish?: boolean
}

type WebhookContextParams<P extends InputPropertyMap> = {
    propsValue: StaticPropsValue<P>
    body: unknown
}
