import { httpClient, HttpMethod } from '@activepieces/pieces-common';

async function request<T = unknown>({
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
    url: BASE_URL + path,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body,
    queryParams: query,
  });
  return response.body;
}

const BASE_URL = 'https://sidequestpays.com';

export const sideQuestCommon = { baseUrl: BASE_URL, request };
