import { HttpMethod, httpClient, QueryParams } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { watchgooseAuth } from '../..';

export function extractCheckUuid(check: WatchgooseCheck): string | undefined {
  if (!check.ping_url) return undefined;
  const match = check.ping_url.match(/\/ping\/([0-9a-fA-F-]{36})\/?$/);
  return match ? match[1] : undefined;
}

export function sanitizeCheck(
  check: WatchgooseCheck,
): Omit<WatchgooseCheck, 'ping_url' | 'pause_url' | 'resume_url' | 'update_url'> & { uuid?: string } {
  const uuid = extractCheckUuid(check);
  const { ping_url: _p, pause_url: _pa, resume_url: _r, update_url: _u, ...safe } = check;
  return uuid ? { ...safe, uuid } : safe;
}

export async function watchgooseRequest<T>(params: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  queryParams?: QueryParams;
  body?: unknown;
}): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    method: params.method,
    url: `${WATCHGOOSE_API_BASE}${params.path}`,
    headers: {
      'X-Api-Key': params.apiKey,
      Accept: 'application/json',
    },
    queryParams: params.queryParams,
    body: params.body,
  });
  return response.body;
}

export const WATCHGOOSE_API_BASE = 'https://watchgoose.com/api/v3';
export const WATCHGOOSE_PING_BASE = 'https://watchgoose.com/ping';

export const checkDropdownProp = Property.Dropdown({
  auth: watchgooseAuth,
  displayName: 'Check',
  description: 'Select a Watchgoose check from the connected project.',
  required: true,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return {
        disabled: true,
        placeholder: 'Connect your Watchgoose Project API Key first',
        options: [],
      };
    }
    const data = await watchgooseRequest<{ checks: WatchgooseCheck[] }>({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: '/checks/',
    });
    const options = (data.checks ?? [])
      .map((c) => {
        const uuid = extractCheckUuid(c);
        return {
          label: `${c.name} (${c.status})`,
          value: uuid ?? c.unique_key ?? '',
        };
      })
      .filter((o) => o.value.length > 0);
    return {
      disabled: false,
      options,
    };
  },
});

export interface WatchgooseCheck {
  name: string;
  slug: string;
  tags: string;
  desc: string;
  grace: number;
  n_pings: number;
  status: string;
  last_ping: string | null;
  next_ping: string | null;
  timeout?: number;
  schedule?: string;
  tz?: string;
  unique_key?: string;
  ping_url?: string;
  pause_url?: string;
  resume_url?: string;
  update_url?: string;
}
