import {
  HttpMessageBody,
  HttpMethod,
  HttpRequest,
  QueryParams,
  httpClient,
} from '@activepieces/pieces-common';

export const TINYFISH_SEARCH_URL = 'https://api.search.tinyfish.ai';
export const TINYFISH_FETCH_URL = 'https://api.fetch.tinyfish.ai';
export const TINYFISH_AGENT_URL = 'https://agent.tinyfish.ai';

async function callApi<TResponse extends HttpMessageBody>({
  apiKey,
  baseUrl,
  method,
  path,
  body,
  queryParams,
  timeout,
}: {
  apiKey: string;
  baseUrl: string;
  method: HttpMethod;
  path: string;
  body?: unknown;
  queryParams?: QueryParams;
  timeout?: number;
}): Promise<TResponse> {
  const request: HttpRequest = {
    method,
    url: `${baseUrl}${path}`,
    headers: {
      'X-API-Key': apiKey,
      'Content-Type': 'application/json',
    },
    body,
    queryParams,
    timeout,
  };
  const response = await httpClient.sendRequest<TResponse>(request);
  return response.body;
}

export const tinyfishClient = {
  request: callApi,
};

export function cleanList(values: unknown[] | undefined): string[] {
  return (values ?? [])
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim())
    .filter((v) => v.length > 0);
}
