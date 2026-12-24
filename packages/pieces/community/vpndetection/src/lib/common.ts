import { send, type Call } from './client';

export const VPNDETECTION_API_URL = 'https://api.vpndetection.io';

// The piece's own version, held to package.json's by a test. The User-Agent names the brand first, as every
// VPNDetection client does.
export const PIECE_VERSION = '0.0.7';
export const USER_AGENT = `vpndetection-activepieces/${PIECE_VERSION}`;

// The most addresses POST /batch takes in one call.
export const MAX_BATCH = 1000;

// Flags only a key on a paid plan carries. An answer missing any is partial, so a
// missing flag never reads as false. A bogon (a private or reserved address) is never partial: nothing to check.
const KEYED_FLAGS = ['is_hosting', 'is_cdn', 'is_resproxy', 'is_dcproxy', 'is_mobproxy', 'is_ispproxy', 'is_pubproxy'];

export type LookupResult = Record<string, unknown> & { ip: string };

export function withPartial(result: LookupResult): LookupResult & { partial: boolean } {
  return { ...result, partial: result['is_bogon'] !== true && KEYED_FLAGS.some((flag) => result[flag] === undefined) };
}

export function readKey(auth: { secret_text: string }): string {
  return auth.secret_text.trim();
}

async function call<T>(params: { method: Call['method']; path: string; apiKey: string; body?: unknown }): Promise<T> {
  const { status, body } = await send(`${VPNDETECTION_API_URL}${params.path}`, {
    method: params.method,
    headers: headersFor(params.apiKey),
    body: params.body,
  });
  if (status < 200 || status > 299) {
    const message = (body as { error?: unknown } | null)?.error;
    throw new Error(`VPNDetection answered ${status}: ${typeof message === 'string' ? message : JSON.stringify(body)}`);
  }
  // A proxy's own page sent as a 200 is no lookup: a flow would read it as an address with nothing against it.
  if (typeof body !== 'object' || body === null) {
    throw new Error('VPNDetection could not be reached: the answer was not JSON');
  }
  return body as T;
}

export function headersFor(apiKey: string): Record<string, string> {
  return { Authorization: `Bearer ${apiKey}`, 'User-Agent': USER_AGENT };
}

// A field mapped from an earlier step can resolve empty when the flow runs, which the builder's required check never
// sees. Sent as is, it would reach the API as GET / and fail with a 404 that says nothing about the field.
function pathPart(value: string | undefined, what: string): string {
  const trimmed = (value ?? '').trim();
  if (trimmed === '') {
    throw new Error(`${what} is empty. If it's mapped from an earlier step, that step's output didn't hold one.`);
  }
  return encodeURIComponent(trimmed);
}

// The API answers /myip for whoever asks, which is Activepieces' server. A flow that checks a visitor's address must not
// take that for theirs. What passes this and is no address, the API refuses.
const ADDRESS = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[\da-f.]*:[\da-f.:]*(?:%\S+)?)$/i;

export async function lookupIp(apiKey: string, ip: string): Promise<LookupResult> {
  const text = (ip ?? '').trim();
  if (text !== '' && !ADDRESS.test(text)) {
    throw new Error(`"${text}" is not an IP address`);
  }
  return call<LookupResult>({ method: 'GET', path: `/${pathPart(ip, 'The IP address')}`, apiKey });
}

export type BatchAnswer = {
  results: Record<string, LookupResult>;
  errors: Record<string, { status: number; error: string }>;
};

export async function lookupIps(apiKey: string, ips: string[]): Promise<BatchAnswer> {
  return call<BatchAnswer>({ method: 'POST', path: '/batch', apiKey, body: { ips } });
}

// Each address's answer, in the order asked. Read as maps, since `constructor` is "in" every object.
export function inOrder(ips: string[], answer: BatchAnswer) {
  const results = new Map(Object.entries(answer.results));
  const errors = new Map(Object.entries(answer.errors));
  return {
    results: ips.flatMap((ip) => {
      const result = results.get(ip);
      return result === undefined ? [] : [{ input: ip, ...withPartial(result) }];
    }),
    errors: ips.flatMap((ip) => {
      const error = errors.get(ip);
      return error === undefined ? [] : [{ input: ip, ...error }];
    }),
  };
}

export function parseIps(input: unknown): string[] {
  const values = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/[\s,]+/) : [];
  const ips = [...new Set(values.map((value) => String(value).trim()).filter((value) => value !== ''))];
  if (ips.length === 0) {
    throw new Error('Give at least one IP address.');
  }
  if (ips.length > MAX_BATCH) {
    throw new Error(`Lookup IPs takes at most ${MAX_BATCH} addresses in one call; ${ips.length} were given.`);
  }
  return ips;
}
