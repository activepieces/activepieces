import {
  httpClient,
  HttpError,
  HttpMethod,
  HttpRequest,
  HttpMessageBody,
  QueryParams,
} from '@activepieces/pieces-common';

async function getAccessToken({ auth }: { auth: SendPulseAuthProps }): Promise<string> {
  const now = Date.now();
  const cacheKey = JSON.stringify([auth.clientId, auth.clientSecret]);
  const cached = tokenCache.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    return cached.token;
  }

  const response = await httpClient.sendRequest<{
    access_token: string;
    expires_in: number;
  }>({
    method: HttpMethod.POST,
    url: `${SENDPULSE_BASE_URL}/oauth/access_token`,
    headers: {
      'Content-Type': 'application/json',
    },
    body: {
      grant_type: 'client_credentials',
      client_id: auth.clientId,
      client_secret: auth.clientSecret,
    },
    redactBodyInErrors: true,
  });

  const token = response.body.access_token;
  for (const [key, entry] of tokenCache) {
    if (entry.expiresAt <= now) {
      tokenCache.delete(key);
    }
  }
  tokenCache.set(cacheKey, {
    token,
    expiresAt: now + response.body.expires_in * 1000 - TOKEN_EARLY_EXPIRY_MS,
  });
  return token;
}

async function sendpulseApiCall<T extends HttpMessageBody>({
  method,
  resourceUri,
  query,
  body,
  auth,
}: SendPulseApiCallParams): Promise<T> {
  const token = await getAccessToken({ auth });

  const queryParams: QueryParams = {};
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== null && value !== undefined) {
        queryParams[key] = String(value);
      }
    }
  }

  const request: HttpRequest = {
    method,
    url: `${SENDPULSE_BASE_URL}${resourceUri}`,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    queryParams,
    body,
    redactBodyInErrors: true,
  };

  try {
    const response = await httpClient.sendRequest<T>(request);
    return response.body;
  } catch (error: unknown) {
    throw new Error(describeError({ error }));
  }
}

function describeError({ error }: { error: unknown }): string {
  if (error instanceof HttpError) {
    const status = error.response.status;
    const message = readMessage({ body: error.response.body });
    return `SendPulse API Error (${status}): ${message ?? `HTTP ${status}`}`;
  }
  const message = error instanceof Error && error.message ? error.message : 'Unknown error';
  return `SendPulse API Error (Unknown): ${message}`;
}

function readMessage({ body }: { body: unknown }): string | undefined {
  if (typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string') {
    return body.message;
  }
  return undefined;
}

const tokenCache = new Map<string, { token: string; expiresAt: number }>();
const TOKEN_EARLY_EXPIRY_MS = 30 * 1000;

export const SENDPULSE_BASE_URL = 'https://api.sendpulse.com';

export { getAccessToken, sendpulseApiCall };

export type SendPulseAuthProps = {
  clientId: string;
  clientSecret: string;
};

export type SendPulseApiCallParams = {
  method: HttpMethod;
  resourceUri: string;
  query?: Record<string, string | number | string[] | undefined>;
  body?: HttpMessageBody;
  auth: SendPulseAuthProps;
};
