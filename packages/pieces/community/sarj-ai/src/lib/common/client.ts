import {
  AuthenticationType,
  httpClient,
  HttpMethod,
} from '@activepieces/pieces-common';

const baseUrl = 'https://platform-api.sarj.ai/api/v1';
const callIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function checkReadAccess(apiKey: string): Promise<void> {
  await httpClient.sendRequest({
    method: HttpMethod.GET,
    url: baseUrl + '/calls',
    authentication: { type: AuthenticationType.BEARER_TOKEN, token: apiKey },
    queryParams: { limit: '1' },
  });
}

async function getCall({ apiKey, callId }: { apiKey: string; callId: string }): Promise<unknown> {
  const id = callId.trim();
  if (!callIdPattern.test(id)) {
    throw new Error('Enter the UUID of a Sarj AI call.');
  }

  const response = await httpClient.sendRequest<{ data: unknown }>({
    method: HttpMethod.GET,
    url: baseUrl + '/calls/' + encodeURIComponent(id),
    authentication: { type: AuthenticationType.BEARER_TOKEN, token: apiKey },
  });

  return response.body.data;
}

export const sarjApi = { checkReadAccess, getCall };
