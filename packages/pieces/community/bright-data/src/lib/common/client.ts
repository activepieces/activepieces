import { HttpError, HttpMethod, HttpResponse, httpClient } from '@activepieces/pieces-common';
import { z } from 'zod';

async function request({ apiKey, method, path, queryParams, body, timeoutMs = 60000, responseType = 'json' }: RequestParams): Promise<HttpResponse<unknown>> {
  try {
    return await httpClient.sendRequest<unknown>({
      method,
      url: `${path === REQUEST_PATH ? BRIGHT_DATA_REQUEST_URL : BRIGHT_DATA_API_URL}${path}`,
      headers: { Authorization: `Bearer ${apiKey.trim()}`, 'User-Agent': USER_AGENT },
      queryParams,
      body,
      timeout: timeoutMs,
      responseType,
      followRedirects: false,
    });
  } catch (error) {
    throw toBrightDataError({ error, timeoutMs });
  }
}

async function requestThroughZone({ apiKey, product, zone, body, timeoutMs, responseType }: ZoneRequestParams): Promise<HttpResponse<unknown>> {
  const chosenZone = zone?.trim();
  const name = chosenZone || DEFAULT_ZONES[product];
  const send = () => request({ apiKey, method: HttpMethod.POST, path: REQUEST_PATH, body: { ...body, zone: name, format: 'raw' }, timeoutMs, responseType });
  try {
    return await send();
  } catch (error) {
    if (!isZoneMissing(error)) {
      throw error;
    }
    if (chosenZone) {
      throw new BrightDataError({ message: `The Bright Data zone "${name}" does not exist. Pick another zone, or clear the Zone field to use the default one.`, status: 403 });
    }
  }
  await createZone({ apiKey, product, name });
  return retryWhileZoneIsMissing({ send });
}

async function createZone({ apiKey, product, name }: { apiKey: string; product: Product; name: string }): Promise<void> {
  const plan = product === 'serp' ? { type: 'unblocker', serp: true } : { type: 'unblocker' };
  try {
    await request({ apiKey, method: HttpMethod.POST, path: '/zone', body: { zone: { name, type: 'unblocker' }, plan }, timeoutMs: 30000 });
  } catch (error) {
    if (!(error instanceof BrightDataError)) {
      throw error;
    }
    if (error.status === 409 || /already exists|duplicate/i.test(error.message)) {
      return;
    }
    if (error.status !== 400 && error.status !== 403) {
      throw error;
    }
    throw new BrightDataError({
      message: `Your Bright Data account has no "${name}" zone and it could not be created. This needs an API key with admin permissions and, for Web Unlocker, a verified business email and a payment method on the account. You can also pick an existing zone in this step's Zone field. (${error.message})`,
      status: error.status,
    });
  }
}

async function retryWhileZoneIsMissing({ send }: { send: () => Promise<HttpResponse<unknown>> }): Promise<HttpResponse<unknown>> {
  for (const delayMs of NEW_ZONE_RETRY_DELAYS_MS) {
    await sleep(delayMs);
    try {
      return await send();
    } catch (error) {
      if (!isZoneMissing(error)) {
        throw error;
      }
    }
  }
  return send();
}

async function listZones({ apiKey }: { apiKey: string }): Promise<Zone[]> {
  const response = await request({ apiKey, method: HttpMethod.GET, path: '/zone/get_active_zones', timeoutMs: 30000 });
  return z.array(zoneSchema).catch([]).parse(response.body);
}

function readHeader({ response, name }: { response: HttpResponse<unknown>; name: string }): string | null {
  const value = response.headers?.[name.toLowerCase()];
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

function isZoneMissing(error: unknown): boolean {
  return error instanceof BrightDataError && error.message.includes('zone_not_found');
}

function isAccountError(error: unknown): boolean {
  return error instanceof BrightDataError && ACCOUNT_ERROR_STATUSES.includes(error.status);
}

function isTemporaryError(error: unknown): boolean {
  return error instanceof BrightDataError && (error.status === 0 || error.status === 429 || error.status >= 500);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toBrightDataError({ error, timeoutMs }: { error: unknown; timeoutMs: number }): BrightDataError {
  if (error instanceof HttpError) {
    const { status, body } = error.response;
    const detail = (typeof body === 'string' ? body : JSON.stringify(body) ?? '').slice(0, 300);
    return new BrightDataError({ message: describeStatus({ status, detail }), status });
  }
  if (error instanceof Error && error.name === 'AbortError') {
    return new BrightDataError({ message: `Bright Data did not answer within ${Math.round(timeoutMs / 1000)} seconds. Try again.`, status: 0 });
  }
  return new BrightDataError({ message: 'Could not reach Bright Data. Check the network connection and try again.', status: 0 });
}

function describeStatus({ status, detail }: { status: number; detail: string }): string {
  switch (status) {
    case 401:
      return 'Bright Data rejected the API key. Check the key in your Bright Data connection.';
    case 402:
      return 'Your Bright Data account has no remaining balance or free credits.';
    case 429:
      return 'Bright Data rate limit reached. Wait a moment, then try again.';
    default:
      return `Bright Data error (HTTP ${status}): ${detail || 'no details returned'}`;
  }
}

class BrightDataError extends Error {
  readonly status: number;

  constructor({ message, status }: { message: string; status: number }) {
    super(message);
    this.name = 'BrightDataError';
    this.status = status;
  }
}

const zoneSchema = z.object({ name: z.string(), type: z.string() });

const DEFAULT_ZONES: Record<Product, string> = {
  serp: 'activepieces_serp',
  unblocker: 'activepieces_unlocker',
};

const NEW_ZONE_RETRY_DELAYS_MS = [1000, 3000];

const ACCOUNT_ERROR_STATUSES = [401, 402, 403];

const USER_AGENT = 'activepieces-brightdata/0.0.1';

const REQUEST_PATH = '/request';

export const BRIGHT_DATA_API_URL = 'https://api.brightdata.com';

// SERP API and Web Unlocker requests have their own host.
export const BRIGHT_DATA_REQUEST_URL = 'https://ub.api.brightdata.com';

export const brightDataClient = {
  request,
  requestThroughZone,
  listZones,
  readHeader,
  isAccountError,
  isTemporaryError,
  sleep,
};

export type Product = 'serp' | 'unblocker';

type Zone = z.infer<typeof zoneSchema>;

type RequestParams = {
  apiKey: string;
  method: HttpMethod;
  path: string;
  queryParams?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  responseType?: 'json' | 'text' | 'arraybuffer';
};

type ZoneRequestParams = {
  apiKey: string;
  product: Product;
  zone: string | undefined;
  body: Record<string, unknown>;
  timeoutMs: number;
  responseType?: 'json' | 'text' | 'arraybuffer';
};
