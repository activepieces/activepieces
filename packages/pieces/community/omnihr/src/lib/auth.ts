import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

// Docs: https://api-docs.omnihr.co/#get-a-token
const ACCESS_TOKEN_EXPIRY_BUFFER_SECONDS = 5 * 60;
const OMNIHR_TOKEN_URL = 'https://api.omnihr.co/api/v1/auth/token/';

export const omnihrAuth = PieceAuth.CustomAuth({
  description:
    'Connect with an API token (recommended), or with your username and password. Create a token in Omni under **Connector Tools → API Tokens**.',
  required: true,
  props: {
    apiToken: PieceAuth.SecretText({
      displayName: 'API Token',
      description:
        'Your OmniHR personal access token, starting with `omni_pat_`. If set, it is used instead of the username and password.',
      required: false,
    }),
    username: Property.ShortText({
      displayName: 'Username',
      description: 'Your OmniHR email address. Not needed with an API token.',
      required: false,
    }),
    password: PieceAuth.SecretText({
      displayName: 'Password',
      description: 'Your OmniHR password. Not needed with an API token.',
      required: false,
    }),
    origin: Property.ShortText({
      displayName: 'Origin',
      description: 'Your OmniHR origin URL',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    if (auth.apiToken?.trim()) {
      return { valid: true };
    }
    if (!auth.username || !auth.password) {
      return {
        valid: false,
        error: 'Enter an API token, or both a username and password.',
      };
    }
    try {
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url: OMNIHR_TOKEN_URL,
        headers: {
          'Content-Type': 'application/json',
          Origin: auth.origin,
        },
        body: {
          username: auth.username,
          password: auth.password,
        },
        redactBodyInErrors: true,
      });
      return {
        valid: true,
      };
    } catch (error: unknown) {
      return {
        valid: false,
        error: `Authentication failed: ${describeLoginFailure(error)}`,
      };
    }
  },
  refresh: {
    generate: async ({ auth }) => {
      const apiToken = auth.apiToken?.trim();
      if (apiToken) {
        return { access_token: apiToken, expires_in: 0 };
      }
      const tokenResponse = await httpClient.sendRequest<{
        access: string;
        refresh: string;
        access_exp: string;
        refresh_exp: string;
      }>({
        method: HttpMethod.POST,
        url: OMNIHR_TOKEN_URL,
        headers: {
          'Content-Type': 'application/json',
          Origin: auth.origin,
        },
        body: {
          username: auth.username,
          password: auth.password,
        },
        redactBodyInErrors: true,
      });

      const expiresIn =
        Number(tokenResponse.body.access_exp) -
        Math.floor(Date.now() / 1000) -
        ACCESS_TOKEN_EXPIRY_BUFFER_SECONDS;

      return { access_token: tokenResponse.body.access, expires_in: expiresIn };
    },
  },
});

function describeLoginFailure(error: unknown): string {
  if (error instanceof HttpError) {
    return `${responseDetail(error.response.body)} (status ${error.response.status})`;
  }
  return error instanceof Error && error.message ? error.message : 'Invalid credentials';
}

function responseDetail(body: unknown): string {
  if (typeof body === 'string' && body.trim() !== '') {
    return body;
  }
  if (typeof body === 'object' && body !== null && 'detail' in body && typeof body.detail === 'string') {
    return body.detail;
  }
  return isEmptyBody(body) ? 'Invalid credentials' : JSON.stringify(body);
}

function isEmptyBody(body: unknown): boolean {
  return body === null || body === undefined || body === '';
}
