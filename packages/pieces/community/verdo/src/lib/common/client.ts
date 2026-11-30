import {
  httpClient,
  HttpMethod,
  HttpRequest,
} from '@activepieces/pieces-common';

const BASE_URL = 'https://verdo.ink/api';

export async function verdoRequest<T>(params: {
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
      'X-Api-Key': params.auth,
      'User-Agent': 'activepieces-verdo',
    },
    body: params.body,
    queryParams: params.queryParams,
  };
  const response = await httpClient.sendRequest<T>(request);
  return response.body;
}
