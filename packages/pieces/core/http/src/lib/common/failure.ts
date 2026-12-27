import { HttpError, HttpHeaders, toFailsafeOutput } from '@activepieces/pieces-common';
import { InvalidRequestError } from './request';

function nextStep({ error, failureMode, attempt }: NextStepParams): 'retry' | 'continue' | 'throw' {
  const status = error instanceof HttpError ? error.response.status : 0;
  const canRetry = attempt < MAX_ATTEMPTS && !(error instanceof InvalidRequestError);
  switch (failureMode) {
    case 'retry_all':
      return canRetry ? 'retry' : 'throw';
    case 'retry_5xx':
      return canRetry && status >= 500 && status < 600 ? 'retry' : 'throw';
    case 'continue_all':
      return 'continue';
    case 'continue_4xx':
      return status >= 400 && status < 500 ? 'continue' : 'throw';
    default:
      return 'throw';
  }
}

async function waitBeforeRetry({ error, attempt }: { error: unknown; attempt: number }): Promise<void> {
  const delayMs = requestedDelayMs(error) ?? FIRST_DELAY_MS * 2 ** (attempt - 1);
  await new Promise((resolve) => setTimeout(resolve, delayMs));
}

function toOutput({ error, requestBody }: { error: unknown; requestBody: unknown }) {
  const failure = toFailsafeOutput({ error, requestBody });
  const headers: HttpHeaders = error instanceof HttpError ? error.responseHeaders : {};
  return { status: failure.response.status, headers, body: failure.response.body, ...failure };
}

function requestedDelayMs(error: unknown): number | undefined {
  if (!(error instanceof HttpError) || ![429, 503].includes(error.response.status)) {
    return undefined;
  }
  const retryAfter = String(error.responseHeaders['retry-after'] ?? '').trim();
  if (retryAfter === '') {
    return undefined;
  }
  const isSeconds = /^\d+(\.\d+)?$/.test(retryAfter);
  if (!isSeconds && !/\d:\d{2}/.test(retryAfter)) {
    return undefined;
  }
  const delayMs = isSeconds ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now();
  return Number.isNaN(delayMs) ? undefined : Math.min(Math.max(delayMs, 0), MAX_DELAY_MS);
}

const MAX_ATTEMPTS = 3;

const FIRST_DELAY_MS = 2000;

const MAX_DELAY_MS = 60000;

export const httpFailureUtils = {
  nextStep,
  waitBeforeRetry,
  toOutput,
};

type NextStepParams = {
  error: unknown;
  failureMode: string | undefined;
  attempt: number;
};
