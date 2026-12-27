import { PassThrough, Readable } from 'node:stream';
import { tryCatchSync } from '@activepieces/core-utils';
import { BaseHttpClient } from './base-http-client';
import { DelegatingAuthenticationConverter } from './delegating-authentication-converter';
import { HttpError } from './http-error';
import { HttpHeaders } from './http-headers';
import { HttpMessageBody } from './http-message-body';
import { HttpMethod } from './http-method';
import { HttpRequest } from './http-request';
import { HttpRequestBody } from './http-request-body';
import { HttpResponse } from './http-response';

// Native-fetch implementation of HttpClient. SSRF egress is enforced by the engine's
// in-process dns.lookup / Socket.connect guards (see ssrf-guard.ts) when
// AP_NETWORK_MODE=STRICT, which cover fetch via net.connect — so there is no egress
// proxy wiring here. A caller may still pass options.dispatcher for a user-configured
// per-request proxy (the HTTP piece's "Use Proxy" feature).
export class FetchHttpClient extends BaseHttpClient {
  constructor(
    baseUrl = '',
    authenticationConverter: DelegatingAuthenticationConverter = new DelegatingAuthenticationConverter()
  ) {
    super(baseUrl, authenticationConverter);
  }

  async sendRequest<ResponseBody extends HttpMessageBody = any>(
    request: HttpRequest<HttpRequestBody>,
    options?: SendRequestOptions
  ): Promise<HttpResponse<ResponseBody>> {
    process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = '0';

    const { urlWithoutQueryParams, query } = this.getUrl(request);
    const requestHeaders = this.getHeaders(request);
    const headers = isNativeFormData(request.body) ? withoutContentType(requestHeaders) : requestHeaders;
    const addedQuery = new URLSearchParams(Object.entries(request.queryParams ?? {})).toString();
    const queryString = [query, addedQuery].filter((part) => part.length > 0).join('&');
    const finalUrl = queryString ? `${urlWithoutQueryParams}?${queryString}` : urlWithoutQueryParams;

    const responseType = request.responseType ?? 'json';
    const verbatim = request.verbatim === true;
    const followRedirects = request.followRedirects ?? true;
    const retries = request.retries ?? 0;

    const { body, extraHeaders, isStream } = acceptsRequestBody(request.method)
      ? serializeBody(request.body, headers)
      : { body: undefined, extraHeaders: {}, isStream: false };
    const finalHeaders = normalizeHeaders({ ...headers, ...extraHeaders });

    const response = await sendWithRetries(async () => {
      const controller = new AbortController();
      const timeoutId = request.timeout && request.timeout > 0
        ? setTimeout(() => controller.abort(), request.timeout)
        : undefined;
      try {
        const init: FetchInit = {
          method: request.method.toString(),
          headers: finalHeaders,
          body,
          redirect: followRedirects ? 'follow' : 'manual',
          signal: controller.signal,
        };
        if (isStream) {
          init.duplex = 'half';
        }
        // A caller-supplied undici Dispatcher (e.g. a ProxyAgent) for per-request proxying.
        if (options?.dispatcher !== undefined) {
          init.dispatcher = options.dispatcher;
        }
        return await fetch(finalUrl, init);
      } finally {
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
        }
      }
    }, isStream ? 0 : retries);

    const successCeiling = followRedirects ? 300 : 400;
    if (response.status < 200 || response.status >= successCeiling) {
      // A stream response can't carry an error message usefully; read the error body as text.
      const errorBody = await parseResponseBody({ response, responseType: responseType === 'stream' ? 'text' : responseType, verbatim });
      const httpError = new HttpError(request.redactBodyInErrors === true ? REDACTED_BODY : request.body, { status: response.status, responseBody: errorBody, responseHeaders: toHttpHeaders({ headers: response.headers, verbatim }) });
      console.error('[HttpClient#(sanitized error message)] Request failed:', httpError);
      throw httpError;
    }

    const responseBody = await parseResponseBody({ response, responseType, verbatim });
    return {
      status: response.status,
      headers: toHttpHeaders({ headers: response.headers, verbatim }),
      body: responseBody as ResponseBody,
    };
  }
}

const REDACTED_BODY = '[redacted]';

export function acceptsRequestBody(method: HttpMethod): boolean {
  return method !== HttpMethod.GET && method !== HttpMethod.HEAD;
}

function serializeBody(
  body: HttpRequestBody | undefined,
  headers: HttpHeaders
): { body: BodyInit | undefined; extraHeaders: Record<string, string>; isStream: boolean } {
  if (isNil(body)) {
    return { body: undefined, extraHeaders: {}, isStream: false };
  }
  if (isNodeFormData(body)) {
    // A buffered multipart body lets undici send Content-Length; a streamed one is sent
    // chunked without a length, which strict multipart parsers reject with a 500. Streaming
    // with an explicit content-length header is not an option: undici stalls or throws
    // RequestContentLengthMismatchError on stream bodies that carry one.
    const buffered = bufferFormDataIfSafe(body);
    if (buffered !== null) {
      return { body: buffered, extraHeaders: body.getHeaders(), isStream: false };
    }
    const stream = new PassThrough();
    body.on('error', (error) => stream.destroy(error));
    body.pipe(stream);
    return { body: stream as unknown as BodyInit, extraHeaders: body.getHeaders(), isStream: true };
  }
  if (body instanceof Readable) {
    return { body: body as unknown as BodyInit, extraHeaders: {}, isStream: true };
  }
  // Already a wire-ready body — pass through untouched.
  if (
    typeof body === 'string' ||
    Buffer.isBuffer(body) ||
    body instanceof URLSearchParams ||
    body instanceof ArrayBuffer ||
    isNativeFormData(body) ||
    (typeof Blob !== 'undefined' && body instanceof Blob)
  ) {
    return { body: body as BodyInit, extraHeaders: {}, isStream: false };
  }
  const contentType = headers['Content-Type'] ?? headers['content-type'] ?? '';
  if (contentType.includes('application/x-www-form-urlencoded')) {
    return { body: new URLSearchParams(body as Record<string, string>).toString(), extraHeaders: {}, isStream: false };
  }
  return { body: JSON.stringify(body), extraHeaders: {}, isStream: false };
}

async function parseResponseBody({ response, responseType, verbatim }: ParseResponseBodyParams): Promise<unknown> {
  switch (responseType) {
    case 'arraybuffer':
      return Buffer.from(await response.arrayBuffer());
    case 'stream':
      // @ts-expect-error -- undici streams a Node web ReadableStream body; the DOM fetch types omit the fromWeb overload
      return isNil(response.body) ? Readable.from([]) : Readable.fromWeb(response.body);
    case 'blob':
      return await response.blob();
    case 'text':
      return verbatim ? await readDeclaredText(response) : await response.text();
    case 'json':
    default: {
      const text = verbatim ? await readDeclaredText(response) : await response.text();
      if (text.length === 0) {
        return undefined;
      }
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    }
  }
}

async function readDeclaredText(response: Response): Promise<string> {
  const contentType = response.headers.get('content-type');
  const charset = /charset\s*=\s*["']?([^\s;"']+)/i.exec(String(contentType ?? ''))?.[1];
  if (isNil(charset) || /^utf-?8$/i.test(charset)) {
    return await response.text();
  }
  const bytes = await response.arrayBuffer();
  if (/[/+]json/i.test(String(contentType)) && !/^(utf-?16|iso-2022)/i.test(charset)) {
    const { data: utf8Text } = tryCatchSync(() => new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!isNil(utf8Text)) {
      return utf8Text;
    }
  }
  const { data: text } = tryCatchSync(() => new TextDecoder(charset).decode(bytes));
  return text ?? new TextDecoder().decode(bytes);
}

async function sendWithRetries(fn: () => Promise<Response>, retries: number): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fn();
      if (response.status >= 500 && attempt < retries) {
        await backoff(attempt);
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await backoff(attempt);
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

function backoff(attempt: number): Promise<void> {
  const delayMs = Math.min(1000 * 2 ** attempt, 30000);
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

function normalizeHeaders(headers: HttpHeaders): Record<string, string> {
  const entriesByLowerCaseKey = new Map<string, [string, string]>();
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) {
      continue;
    }
    entriesByLowerCaseKey.set(key.toLowerCase(), [key, Array.isArray(value) ? value.join(', ') : value]);
  }
  return Object.fromEntries(entriesByLowerCaseKey.values());
}

function toHttpHeaders({ headers, verbatim }: { headers: Headers; verbatim: boolean }): HttpHeaders {
  const result: Record<string, string> = {};
  const cookies: string[] = [];
  headers.forEach((value, key) => {
    result[key] = value;
    if (key === 'set-cookie') {
      cookies.push(value);
    }
  });
  return verbatim && cookies.length > 1 ? { ...result, 'set-cookie': cookies } : result;
}

function bufferFormDataIfSafe(body: NodeFormData): Buffer | null {
  if (!body.hasKnownLength() || body.getLengthSync() > MAX_BUFFERED_FORM_DATA_BYTES) {
    return null;
  }
  // getBuffer throws on stream parts appended with an explicit knownLength; fall back to streaming.
  const { data } = tryCatchSync(() => body.getBuffer());
  return data;
}

function isNodeFormData(body: unknown): body is NodeFormData {
  return (
    typeof body === 'object' &&
    body !== null &&
    typeof (body as NodeFormData).getHeaders === 'function' &&
    typeof (body as NodeFormData).pipe === 'function' &&
    typeof (body as NodeFormData).on === 'function'
  );
}

function isNativeFormData(body: unknown): body is FormData {
  return typeof FormData !== 'undefined' && body instanceof FormData;
}

function withoutContentType(headers: HttpHeaders): HttpHeaders {
  return Object.fromEntries(Object.entries(headers).filter(([key]) => key.toLowerCase() !== 'content-type'));
}

function isNil(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

type NodeFormData = {
  getHeaders: () => Record<string, string>;
  pipe: (...args: unknown[]) => unknown;
  on: (event: 'error', listener: (error: Error) => void) => unknown;
  hasKnownLength: () => boolean;
  getLengthSync: () => number;
  getBuffer: () => Buffer;
};

const MAX_BUFFERED_FORM_DATA_BYTES = 100 * 1024 * 1024;

type ResponseType = NonNullable<HttpRequest['responseType']>;

type FetchInit = RequestInit & { duplex?: 'half', dispatcher?: unknown };

export type SendRequestOptions = {
  dispatcher?: unknown;
};

export { FetchHttpClient as AxiosHttpClient };

type ParseResponseBodyParams = {
  response: Response;
  responseType: ResponseType;
  verbatim: boolean;
};
