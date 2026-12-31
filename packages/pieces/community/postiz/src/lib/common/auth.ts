import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';

export const postizAuth = PieceAuth.CustomAuth({
  displayName: 'Postiz Connection',
  required: true,
  props: {
    base_url: Property.ShortText({
      displayName: 'Base URL',
      description:
        'Keep the default for Postiz Cloud. Self-hosted: use your domain followed by /api/public/v1.',
      required: true,
      defaultValue: 'https://api.postiz.com/public/v1',
    }),
    api_key: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'In Postiz, open Settings, Developers, Public API and copy your API key. Postiz Cloud needs the Standard plan or above.',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    try {
      const response = await httpClient.sendRequest<{ connected?: boolean }>({
        method: HttpMethod.GET,
        url: `${normalizeBaseUrl({ baseUrl: auth.base_url })}/is-connected`,
        headers: {
          Authorization: auth.api_key,
          Accept: 'application/json',
        },
      });
      return response.body?.connected === true
        ? { valid: true }
        : { valid: false, error: `This address did not answer like the Postiz API. ${BASE_URL_HINT}` };
    } catch (error) {
      return {
        valid: false,
        error: describeConnectionError({ error }),
      };
    }
  },
});

function normalizeBaseUrl({ baseUrl }: { baseUrl: string | undefined }): string {
  const trimmed = (baseUrl ?? '').trim().replace(/\/+$/, '');
  if (trimmed.length === 0) {
    return DEFAULT_BASE_URL;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function readStatus({ error }: { error: unknown }): number | undefined {
  const response = error instanceof Object ? Reflect.get(error, 'response') : undefined;
  const status = response instanceof Object ? Reflect.get(response, 'status') : undefined;
  return typeof status === 'number' ? status : undefined;
}

function readVendorMessage({ error }: { error: unknown }): string {
  const response = error instanceof Object ? Reflect.get(error, 'response') : undefined;
  const body = response instanceof Object ? Reflect.get(response, 'body') : undefined;
  if (typeof body === 'string' && body.trim().length > 0 && !body.trim().startsWith('<')) {
    return body.trim().slice(0, 300);
  }
  if (body instanceof Object) {
    const message = Reflect.get(body, 'msg') ?? Reflect.get(body, 'message');
    if (typeof message === 'string' && message.length > 0) {
      return message.slice(0, 300);
    }
    if (Array.isArray(message) && message.length > 0) {
      return message.map(String).join(', ').slice(0, 300);
    }
    return JSON.stringify(body).slice(0, 300);
  }
  if (readStatus({ error }) !== undefined || !(error instanceof Error)) {
    return 'no details given';
  }
  const cause = error.cause instanceof Error ? error.cause.message || String(Reflect.get(error.cause, 'code') ?? '') : '';
  return [error.message, cause].filter((text) => text.length > 0).join(': ').slice(0, 300) || 'no details given';
}

function describeConnectionError({ error }: { error: unknown }): string {
  const status = readStatus({ error });
  const message = readVendorMessage({ error });
  if (status === 401) {
    return /subscription/i.test(message) ? `Postiz refused the API key: ${message}` : 'Invalid API key';
  }
  if (status === 404) {
    return `Postiz returned 404 (${message}). ${BASE_URL_HINT}`;
  }
  if (status !== undefined) {
    return `Postiz returned ${status}: ${message}`;
  }
  return error instanceof Error && error.message.startsWith(NOT_A_LIST) ? error.message : `Could not reach Postiz: ${message}`;
}

const DEFAULT_BASE_URL = 'https://api.postiz.com/public/v1';
const BASE_URL_HINT = 'Check that the Base URL ends with /public/v1, or /api/public/v1 when self-hosted.';
const NOT_A_LIST = 'Postiz did not return a list';

export { normalizeBaseUrl, describeConnectionError, readStatus, readVendorMessage, BASE_URL_HINT, NOT_A_LIST };

export type PostizAuth = {
  props: {
    base_url?: string;
    api_key: string;
  };
};
