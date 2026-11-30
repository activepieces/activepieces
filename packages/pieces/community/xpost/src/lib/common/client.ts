import {
  AuthenticationType,
  httpClient,
  HttpError,
  HttpMessageBody,
  HttpMethod,
  QueryParams,
} from '@activepieces/pieces-common';

async function request<T extends HttpMessageBody>({
  token,
  method,
  path,
  body,
  queryParams,
}: {
  token: string;
  method: HttpMethod;
  path: string;
  body?: unknown;
  queryParams?: QueryParams;
}): Promise<T> {
  try {
    const response = await httpClient.sendRequest<T>({
      method,
      url: `${API_URL}${path}`,
      authentication: { type: AuthenticationType.BEARER_TOKEN, token },
      body,
      queryParams,
    });
    return response.body;
  } catch (error) {
    throw new Error(describeError({ error }));
  }
}

function describeError({ error }: { error: unknown }): string {
  if (!(error instanceof HttpError)) {
    return error instanceof Error ? error.message : 'xpost could not be reached.';
  }
  const status = error.response.status;
  const reason = readReason({ body: error.response.body });
  if (status === 401) {
    return 'xpost rejected the API key. Create a new key in xpost under AI agents → Keys and reconnect.';
  }
  if (status === 429) {
    return `xpost rate-limited this key. Wait a minute and try again.${reason ? ` (${reason})` : ''}`;
  }
  return reason ? `xpost answered ${status}: ${reason}` : `xpost answered ${status}.`;
}

function readReason({ body }: { body: unknown }): string | undefined {
  if (typeof body !== 'object' || body === null) {
    return typeof body === 'string' && body.length > 0 ? body : undefined;
  }
  const record: Record<string, unknown> = { ...body };
  const parts = [record['error'], record['message'], record['hint']]
    .filter((part): part is string => typeof part === 'string' && part.length > 0);
  const violations = Array.isArray(record['violations'])
    ? record['violations']
        .map((violation: unknown) =>
          typeof violation === 'object' && violation !== null && 'detail' in violation && typeof violation.detail === 'string'
            ? violation.detail
            : undefined,
        )
        .filter((detail): detail is string => detail !== undefined)
    : [];
  const all = [...parts, ...violations];
  return all.length > 0 ? all.join(' ') : undefined;
}

async function accountLookup({ token }: { token: string }): Promise<Map<string, { platform: string; username: string }>> {
  const response = await request<{ data: { id: string; platform: string; username: string }[] }>({
    token,
    method: HttpMethod.GET,
    path: '/social-accounts',
  });
  return new Map(response.data.map((account) => [account.id, { platform: account.platform, username: account.username }]));
}

const API_URL = 'https://xpost.to/api/v1';

export const xpostClient = { request, describeError, accountLookup, apiUrl: API_URL };
