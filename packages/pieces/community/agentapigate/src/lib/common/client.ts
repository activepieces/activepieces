import {
  AuthenticationType,
  httpClient,
  HttpMethod,
  QueryParams,
} from '@activepieces/pieces-common';

export const AGENTAPIGATE_BASE_URL = 'https://api.agentapigate.ai';
export const AGENTAPIGATE_CLIENT_SOURCE = 'activepieces';

export async function agentapigateGet<T = unknown>(params: {
  apiKey: string;
  path: string;
  queryParams?: Record<string, string | number | boolean | undefined>;
}): Promise<T> {
  const cleanQuery: QueryParams = {};
  if (params.queryParams) {
    for (const [k, v] of Object.entries(params.queryParams)) {
      if (v !== undefined && v !== '') {
        cleanQuery[k] = String(v);
      }
    }
  }

  const response = await httpClient.sendRequest<T>({
    method: HttpMethod.GET,
    url: `${AGENTAPIGATE_BASE_URL}${params.path}`,
    queryParams: cleanQuery,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: params.apiKey.trim(),
    },
    headers: {
      Accept: 'application/json',
      'X-Client-Source': AGENTAPIGATE_CLIENT_SOURCE,
    },
  });

  return response.body;
}
