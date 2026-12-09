import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const SIDEQUEST_BASE_URL = 'https://sidequestpays.com';

export async function sideQuestRequest<T = unknown>({
  apiKey,
  method,
  path,
  body,
  query,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  body?: Record<string, unknown>;
  query?: Record<string, string>;
}): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    method,
    url: SIDEQUEST_BASE_URL + path,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body,
    queryParams: query,
  });
  return response.body;
}
