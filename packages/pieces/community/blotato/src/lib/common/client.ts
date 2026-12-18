import {
  HttpMessageBody,
  HttpMethod,
  HttpResponse,
  QueryParams,
  httpClient,
} from '@activepieces/pieces-common';
import type { BlotatoAuthValue } from './auth';

export function getApiKey(auth: BlotatoAuthValue): string {
  const key = typeof auth === 'string' ? auth : auth.secret_text;
  const trimmed = key?.trim();
  if (!trimmed) {
    throw new Error('Missing Blotato API key.');
  }
  return trimmed;
}

export function assertBlotatoUrl(rawUrl: string): void {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Enter a Blotato API path or URL.');
  }
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
      throw new Error('Custom API calls must target https://backend.blotato.com.');
    }
    return;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Enter a valid relative path or https://backend.blotato.com URL.');
  }
  if (parsed.origin !== BLOTATO_API_ORIGIN || parsed.username || parsed.password) {
    throw new Error(
      `Custom API calls are restricted to ${BLOTATO_API_ORIGIN} to protect your Blotato API key.`,
    );
  }
}

export function requireId(value: unknown, label: string): string {
  const id = String(value ?? '').trim();
  if (!id || id === '.' || id === '..' || /[\r\n/?#]/.test(id)) {
    throw new Error(`Enter a valid ${label}.`);
  }
  return id;
}

export function normalizeTimestamp(value: string, label: string): string {
  const text = value.trim();
  const parsed = new Date(text);
  if (!Number.isFinite(parsed.getTime())) {
    throw new Error(`${label} must be a valid ISO 8601 date and time.`);
  }
  return parsed.toISOString();
}

export function requireHttpsUrl(value: unknown, message: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw new Error(message);
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error(message);
  }
  return text;
}

export function getBlotatoHeaders(apiKey: string): Record<string, string> {
  return {
    'blotato-api-key': apiKey,
    [BLOTATO_CLIENT_HEADER]: BLOTATO_CLIENT_NAME,
  };
}

export async function blotatoApiCall<T extends HttpMessageBody>({
  auth,
  method,
  path,
  body,
  queryParams,
}: {
  auth: BlotatoAuthValue;
  method: HttpMethod;
  path: string;
  body?: unknown;
  queryParams?: QueryParams;
}): Promise<HttpResponse<T>> {
  const headers: Record<string, string> = getBlotatoHeaders(getApiKey(auth));
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  return await httpClient.sendRequest<T>({
    method,
    url: `${BLOTATO_API_BASE_URL}${path}`,
    headers,
    queryParams,
    body,
    followRedirects: false,
  });
}

export const BLOTATO_API_ORIGIN = 'https://backend.blotato.com';
export const BLOTATO_API_BASE_URL = `${BLOTATO_API_ORIGIN}/v2`;
export const BLOTATO_CLIENT_HEADER = 'x-blotato-client';
export const BLOTATO_CLIENT_NAME = 'activepieces';
