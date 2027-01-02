import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

export const gravitecApi = {
  BASE_URL: 'https://uapi.gravitec.net/api/v3',
  authHeader,
  call,
  isCredentialsRefusal,
  isRecord,
  text,
  required,
  scalars,
};

function authHeader({ username, password }: GravitecCredentials): Record<string, string> {
  return { Authorization: `Basic ${basicToken({ username, password })}` };
}

async function call({
  auth,
  method,
  path,
  query,
  body,
}: {
  auth: GravitecCredentials;
  method: HttpMethod;
  path: string;
  query?: Record<string, string>;
  body?: Record<string, unknown>;
}): Promise<unknown> {
  try {
    const response = await httpClient.sendRequest({
      method,
      url: `${gravitecApi.BASE_URL}${path}`,
      headers: { ...authHeader(auth), 'Content-Type': 'application/json' },
      queryParams: query,
      body,
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.body;
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw new GravitecApiError({
        message:
          'Gravitec did not answer (network error or timeout). If this was a push, check the campaign history in Gravitec before you send it again.',
        status: 0,
      });
    }
    const { status, body: responseBody } = error.response;
    const reasons = reasonsOf({ body: responseBody, auth });
    if (status === 401 || (status === 403 && CREDENTIALS_REFUSAL.test(reasons.join(' ')))) {
      throw new GravitecCredentialsError({ message: credentialsSentence(reasons), status });
    }
    const [reason = ''] = reasons;
    throw new GravitecApiError({ message: describeFailure({ status, reason }), status });
  }
}

function isCredentialsRefusal(error: unknown): boolean {
  return error instanceof GravitecCredentialsError;
}

function credentialsSentence(reasons: string[]): string {
  const said = reasons.join(' ');
  if (UNKNOWN_APP_KEY.test(said)) {
    return 'Gravitec did not recognise the App Key. Copy the App Key and the App Secret again from the settings of your site in the Gravitec dashboard.';
  }
  if (CREDENTIALS_REFUSAL.test(said)) {
    return 'The App Secret does not match the App Key. Copy both again from the settings of your site in the Gravitec dashboard.';
  }
  const detail = reasons.length > 0 ? ` Gravitec said: ${reasons[0]}.` : '';
  return `Gravitec did not accept the App Key and App Secret.${detail} Copy both again from the settings of your site in the Gravitec dashboard.`;
}

function describeFailure({ status, reason }: { status: number; reason: string }): string {
  if (status === 403) {
    if (NO_SUCH_NOTIFICATION.test(reason)) {
      return 'Gravitec has no notification with that ID for this site. Use the Notification ID from the output of a Send Push Notification step.';
    }
    return reason.length > 0 ? `Gravitec refused that: ${reason}.` : 'Gravitec refused that (HTTP 403) and gave no reason.';
  }
  if (status === 429) {
    return 'Gravitec rate limit reached. Try again later.';
  }
  if (status >= 500) {
    return `Gravitec had a problem on its side (HTTP ${status}). Try again later.`;
  }
  if (status === 404) {
    const detail = reason.length > 0 ? `: ${reason}` : '';
    return `Gravitec could not find that${detail}. Check that the ID or token is right and belongs to this site.`;
  }
  if (reason.length > 0) {
    return `Gravitec refused the request: ${reason}.`;
  }
  return `Gravitec answered with HTTP ${status}.`;
}

function reasonsOf({ body, auth }: { body: unknown; auth: GravitecCredentials }): string[] {
  const found = isRecord(body) ? REASON_KEYS.flatMap((key) => reasonTexts(body[key])) : reasonTexts(body);
  return found
    .map((value) => withoutCredentials({ value, auth }))
    .filter((value) => !value.startsWith('<'))
    .map((value) => value.slice(0, MAX_REASON_LENGTH).replace(/[.!]+$/, ''));
}

function reasonTexts(value: unknown): string[] {
  const texts = (Array.isArray(value) ? value : [value]).flatMap((item) => (typeof item === 'string' ? text(item) ?? [] : []));
  return texts.length > 0 ? [texts.join(' ')] : [];
}

function withoutCredentials({ value, auth }: { value: string; auth: GravitecCredentials }): string {
  return [auth.password, auth.password.trim(), basicToken(auth)]
    .filter((secret) => secret.length > 0)
    .reduce((cleaned, secret) => cleaned.split(secret).join('[hidden]'), value);
}

function basicToken({ username, password }: GravitecCredentials): string {
  return Buffer.from(`${username.trim()}:${password.trim()}`).toString('base64');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function required({ value, field }: { value: unknown; field: string }): string {
  const found = text(value);
  if (found === undefined) {
    throw new Error(`${field} is required.`);
  }
  return found;
}

function scalars(body: unknown): Record<string, string | number | boolean | null> {
  return Object.fromEntries(
    Object.entries(isRecord(body) ? body : {}).flatMap(([key, value]) =>
      value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? [[key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase(), value]]
        : []
    )
  );
}

const REQUEST_TIMEOUT_MS = 30000;
const MAX_REASON_LENGTH = 300;
const REASON_KEYS = ['message', 'errorDescription', 'error_message', 'errorMessage', 'description', 'error', 'errors'];
const CREDENTIALS_REFUSAL = /wrong appkey or appsecret|appkey not found|bad auth/i;
const UNKNOWN_APP_KEY = /appkey not found/i;
const NO_SUCH_NOTIFICATION = /no message with id/i;

type GravitecCredentials = { username: string; password: string };

export class GravitecApiError extends Error {
  readonly status: number;

  constructor({ message, status }: { message: string; status: number }) {
    super(message);
    this.name = 'GravitecApiError';
    this.status = status;
  }
}

class GravitecCredentialsError extends GravitecApiError {}
