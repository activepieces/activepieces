import { HttpMethod, httpClient } from '@activepieces/pieces-common';

export const NEXAPILOT_API_BASE =
  'https://hynulduftdkfukmviljj.supabase.co/functions/v1/api';

export const NEXAPILOT_CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'TRY',
  'INR',
  'AUD',
  'CAD',
  'CHF',
  'AED',
  'SGD',
  'JPY',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'BRL',
  'MXN',
] as const;

export async function nexapilotRequest<T = unknown>(params: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  queryParams?: Record<string, string>;
  body?: Record<string, unknown>;
}): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    method: params.method,
    url: `${NEXAPILOT_API_BASE}${params.path}`,
    headers: {
      Authorization: `Bearer ${params.apiKey.trim()}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    queryParams: params.queryParams,
    body: params.body,
  });
  return response.body;
}
