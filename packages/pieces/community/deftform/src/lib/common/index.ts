import {
    httpClient,
    HttpMethod,
    AuthenticationType,
    HttpMessageBody,
    HttpResponse,
} from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { deftformAuth } from '../auth';

const BASE_URL = 'https://deftform.com/api/v1';
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function deftformApiCall<T extends HttpMessageBody>({
    token,
    method,
    path,
    body,
    queryParams,
}: {
    token: string;
    method: HttpMethod;
    path: string;
    body?: unknown;
    queryParams?: Record<string, string>;
}): Promise<HttpResponse<T>> {
    return await httpClient.sendRequest<T>({
        method,
        url: `${BASE_URL}${path}`,
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
        },
        authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token,
        },
        queryParams,
        body,
    });
}

export function getApiToken(context: { auth: { secret_text: string } }): string {
    return context.auth.secret_text;
}

export function getFieldUuid(field: Record<string, unknown>): unknown {
    const { uuid, id } = field;
    return uuid ?? (typeof id === 'string' && UUID_PATTERN.test(id) ? id : null);
}

export function flattenObject(
    obj: Record<string, unknown>,
    prefix = '',
): Record<string, unknown> {
    const result: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(obj)) {
        const flatKey = prefix ? `${prefix}_${key}` : key;

        if (value === null || value === undefined) {
            result[flatKey] = null;
        } else if (Array.isArray(value)) {
            result[flatKey] = value
                .map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v)))
                .join(', ');
        } else if (typeof value === 'object') {
            Object.assign(result, flattenObject(value as Record<string, unknown>, flatKey));
        } else {
            result[flatKey] = value;
        }
    }

    return result;
}

export const DeftformCommon = {
    baseUrl: BASE_URL,
    formDropdown: Property.Dropdown({
        displayName: 'Form',
        refreshers: [],
        required: true,
        auth: deftformAuth,
        options: async ({ auth }) => {
            if (!auth) {
                return { disabled: true, options: [], placeholder: 'Please connect your account first' };
            }
            try {
                const response = await deftformApiCall<{ data: { id: string; name: string }[] }>({
                    token: auth.secret_text,
                    method: HttpMethod.GET,
                    path: '/forms',
                });
                if (response.body.data.length === 0) {
                    return { disabled: false, options: [], placeholder: 'No forms found. Create one in Deftform first.' };
                }
                return {
                    disabled: false,
                    options: response.body.data.map((f) => ({
                        label: f.name,
                        value: f.id,
                    })),
                };
            } catch (error) {
                return { disabled: true, options: [], placeholder: 'Failed to load forms. Check your connection.' };
            }
        },
    }),
};
