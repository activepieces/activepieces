import { HttpError, HttpMethod, HttpResponse, httpClient } from '@activepieces/pieces-common';
import { isNil, tryCatch } from '@activepieces/pieces-framework';
import { epassCardConfig } from './config';
import { epassCardErrorMessages } from './error-messages';

const REQUEST_TIMEOUT_MS = 30000;

class EpassCardRequestError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor({ message, status, code }: { message: string; status: number; code: string | null }) {
    super(message);
    this.name = 'EpassCardRequestError';
    this.status = status;
    this.code = code;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isMeaningfulValue(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === 'string') {
    return value.trim().length > 0;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (isPlainRecord(value)) {
    return Object.keys(value).length > 0;
  }
  return true;
}

function removeEmptyValues(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(removeEmptyValues).filter(isMeaningfulValue);
  }
  if (isPlainRecord(value)) {
    const cleanedEntries = Object.entries(value)
      .map(([key, entry]): [string, unknown] => [key, removeEmptyValues(entry)])
      .filter(([, entry]) => isMeaningfulValue(entry));
    return Object.fromEntries(cleanedEntries);
  }
  return value;
}

function cleanQueryParams(queryParams: QueryParamValues | undefined): Record<string, string> | undefined {
  if (isNil(queryParams)) {
    return undefined;
  }
  const cleanedEntries = Object.entries(queryParams)
    .filter(([, entry]) => isMeaningfulValue(entry))
    .map(([key, entry]): [string, string] => [key, String(entry)]);
  return Object.fromEntries(cleanedEntries);
}

function buildHeaders({ apiKey }: { apiKey: string }): Record<string, string> {
  return {
    'x-api-key': apiKey,
    'X-Request-Origin': epassCardConfig.requestOrigin,
    'User-Agent': `EpassCard-Activepieces/${epassCardConfig.pieceVersion}`,
  };
}

function isHtmlBody(body: unknown): boolean {
  return typeof body === 'string' && /<html|<!doctype html/i.test(body);
}

function readApiMessage(body: unknown): string | null {
  if (typeof body === 'string') {
    const trimmedBody = body.trim();
    return trimmedBody.length > 0 && !isHtmlBody(body) ? trimmedBody : null;
  }
  if (isPlainRecord(body) && typeof body['message'] === 'string' && body['message'].trim().length > 0) {
    return body['message'];
  }
  return null;
}

function readApiCode(body: unknown): string | null {
  if (isPlainRecord(body) && typeof body['code'] === 'string') {
    return body['code'];
  }
  return null;
}

function readErrorLines(body: unknown): string[] {
  if (!isPlainRecord(body) || !Array.isArray(body['errors'])) {
    return [];
  }
  return body['errors']
    .map((entry): string | null => {
      if (typeof entry === 'string') {
        return entry;
      }
      if (isPlainRecord(entry) && typeof entry['message'] === 'string') {
        return entry['message'];
      }
      if (isPlainRecord(entry) && typeof entry['field'] === 'string') {
        return entry['field'];
      }
      return null;
    })
    .filter((line): line is string => line !== null && line.length > 0);
}

function pickServerErrorMessage({ requestContext }: { requestContext: EpassCardRequestContext }): string {
  return requestContext === 'flow-run'
    ? epassCardErrorMessages.serverErrorInRun
    : epassCardErrorMessages.serverErrorOnToggle;
}

function pickMessage({
  status,
  body,
  requestContext,
  passReference,
}: {
  status: number;
  body: unknown;
  requestContext: EpassCardRequestContext;
  passReference: string | undefined;
}): { message: string; code: string | null } {
  const apiMessage = readApiMessage(body);
  const code = readApiCode(body);
  const messageOrFallback = apiMessage ?? epassCardErrorMessages.noDetailsHint;

  if (code === 'UNSTAMP_LOCKED') {
    return { message: epassCardErrorMessages.unstampLocked, code };
  }
  if (status === 401) {
    return { message: epassCardErrorMessages.invalidApiKey, code };
  }
  if (status === 403) {
    if (isHtmlBody(body)) {
      return { message: epassCardErrorMessages.firewall, code };
    }
    if (apiMessage?.includes(epassCardErrorMessages.originNotAllowedApiMessage)) {
      return { message: epassCardErrorMessages.originNotAllowed, code };
    }
    return {
      message: epassCardErrorMessages.refusedRequest({
        apiMessage: apiMessage ?? epassCardErrorMessages.noDetails,
      }),
      code,
    };
  }
  if (status === 400) {
    if (code === 'ALREADY_STAMPED') {
      return { message: epassCardErrorMessages.alreadyStamped, code };
    }
    if (code === 'NO_OPEN_CHECKPOINT') {
      return { message: epassCardErrorMessages.noOpenCheckpoint, code };
    }
    return { message: [messageOrFallback, ...readErrorLines(body)].join('\n'), code };
  }
  if (status === 409) {
    if (requestContext === 'hook-subscribe') {
      return { message: epassCardErrorMessages.hookLimitReached, code };
    }
    if (code === 'AMBIGUOUS_PASS' && !isNil(passReference)) {
      return { message: epassCardErrorMessages.ambiguousPass({ pass: passReference }), code };
    }
    if (code === 'MILESTONE_CHOICE_REQUIRED') {
      return { message: epassCardErrorMessages.milestoneChoiceRequired, code };
    }
    return { message: messageOrFallback, code };
  }
  if (status === 429) {
    return { message: epassCardErrorMessages.rateLimited, code };
  }
  if (status === 503 && requestContext === 'hook-subscribe') {
    return { message: epassCardErrorMessages.instantTriggersUnavailable, code };
  }
  if (status >= 500) {
    return { message: pickServerErrorMessage({ requestContext }), code };
  }
  return { message: messageOrFallback, code };
}

function buildRequestError({
  error,
  requestContext,
  passReference,
}: {
  error: unknown;
  requestContext: EpassCardRequestContext;
  passReference: string | undefined;
}): EpassCardRequestError {
  if (!(error instanceof HttpError)) {
    return new EpassCardRequestError({
      message: pickServerErrorMessage({ requestContext }),
      status: 0,
      code: null,
    });
  }
  const { status, body } = error.response;
  const { message, code } = pickMessage({ status, body, requestContext, passReference });
  return new EpassCardRequestError({ message, status, code });
}

async function sendEpassCardRequest<ResponseBody = unknown>({
  apiKey,
  method,
  url,
  body,
  queryParams,
  isNotFoundAllowed = false,
  requestContext = 'flow-run',
  passReference,
}: SendEpassCardRequestParams): Promise<EpassCardResponse<ResponseBody>> {
  const result = await tryCatch<HttpResponse<ResponseBody>, unknown>(() =>
    httpClient.sendRequest<ResponseBody>({
      method,
      url,
      headers: buildHeaders({ apiKey }),
      body: isNil(body) ? undefined : removeEmptyValues(body),
      queryParams: cleanQueryParams(queryParams),
      responseType: 'json',
      timeout: REQUEST_TIMEOUT_MS,
      redactBodyInErrors: true,
    }),
  );

  if (result.data === null) {
    const { error } = result;
    if (isNotFoundAllowed && error instanceof HttpError && error.response.status === 404) {
      return { status: 404, isNotFound: true, body: null };
    }
    throw buildRequestError({ error, requestContext, passReference });
  }

  const { data: response } = result;
  return { status: response.status, isNotFound: false, body: isNil(response.body) ? null : response.body };
}

type EpassCardRequestContext = 'flow-run' | 'hook-subscribe' | 'hook-unsubscribe';

type QueryParamValues = Record<string, string | number | boolean | null | undefined>;

type SendEpassCardRequestParams = {
  apiKey: string;
  method: HttpMethod;
  url: string;
  body?: unknown;
  queryParams?: QueryParamValues;
  isNotFoundAllowed?: boolean;
  requestContext?: EpassCardRequestContext;
  passReference?: string;
};

type EpassCardResponse<ResponseBody> = {
  status: number;
  isNotFound: boolean;
  body: ResponseBody | null;
};

export const epassCardRequest = {
  send: sendEpassCardRequest,
  removeEmptyValues,
};

export { EpassCardRequestError };
export type { EpassCardRequestContext, EpassCardResponse, SendEpassCardRequestParams };
