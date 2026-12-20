import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const SPORK_API_BASE_URL = 'https://api.spork.run';

export async function sporkRequest<T = unknown>(
  apiKey: string,
  method: HttpMethod,
  path: string,
  body?: Record<string, unknown>
): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    method,
    url: `${SPORK_API_BASE_URL}${path}`,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    ...(body ? { body } : {}),
  });
  return response.body;
}
