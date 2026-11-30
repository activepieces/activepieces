import {
  httpClient,
  HttpMethod,
  HttpRequest,
} from '@activepieces/pieces-common';

const BASE_URL = 'https://settle.ink/api';

export async function settleRequest<T>(params: {
  auth: string;
  method: HttpMethod;
  path: string;
  body?: Record<string, unknown>;
  queryParams?: Record<string, string>;
}): Promise<T> {
  const request: HttpRequest = {
    method: params.method,
    url: `${BASE_URL}${params.path}`,
    headers: {
      Authorization: `Bearer ${params.auth}`,
      'User-Agent': 'activepieces-settle-teams',
    },
    body: params.body,
    queryParams: params.queryParams,
  };
  const response = await httpClient.sendRequest<T>(request);
  return response.body;
}
