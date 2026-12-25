import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { TALKABLE_API_URL } from './constants';

async function request({ auth, method, path, query, body }: TalkableRequestParams): Promise<unknown> {
  const response = await httpClient.sendRequest<unknown>({
    method,
    url: [TALKABLE_API_URL, ...path.map(encodePathSegment)].join('/'),
    headers: { Authorization: `Bearer ${auth.api_key}` },
    queryParams: toQueryParams(query),
    body,
    redactBodyInErrors: true,
  });
  return response.body;
}

function toOriginData(propsValue: Record<string, unknown>): Record<string, unknown> {
  const isUntouchedItems = JSON.stringify(propsValue['items']) === '{}';
  return Object.fromEntries(Object.entries(propsValue).filter(([name]) => name !== 'auth' && !(name === 'items' && isUntouchedItems)));
}

function encodePathSegment(segment: string): string {
  const value = String(segment ?? '');
  if (['', '.', '..'].includes(value.trim())) {
    throw new Error(`"${value}" is not a valid email, code or number for a Talkable request.`);
  }
  return encodeURIComponent(value);
}

function toQueryParams(query: TalkableRequestParams['query'] = {}): Record<string, string> {
  const filled = Object.entries(query).filter(([, value]) => value !== undefined && value !== '');
  return Object.fromEntries(filled.map(([key, value]) => [key, String(value)]));
}

export const talkableClient = { request, toOriginData };

type TalkableRequestParams = {
  auth: { api_key: string };
  method: HttpMethod;
  path: string[];
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
};
