import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

// Docs: https://api-docs.omnihr.co/#auth-jwt
const ACCESS_TOKEN_EXPIRY_BUFFER_SECONDS = 5 * 60;
const OMNIHR_TOKEN_URL = 'https://api.omnihr.co/api/v1/auth/token/';

export const omnihrAuth = PieceAuth.CustomAuth({
  description: 'Enter your OmniHR credentials to authenticate:',
  required: true,
  props: {
    username: Property.ShortText({
      displayName: 'Username',
      description: 'Your OmniHR email address',
      required: true,
    }),
    password: PieceAuth.SecretText({
      displayName: 'Password',
      description: 'Your OmniHR password',
      required: true,
    }),
    origin: Property.ShortText({
      displayName: 'Origin',
      description: 'Your OmniHR origin URL',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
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
