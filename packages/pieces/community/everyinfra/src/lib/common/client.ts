import crypto from 'crypto';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const EVERYINFRA_API_BASE_URL = 'https://api.everyinfra.com';

const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);
const RETRY_DELAYS_MS = [2000, 5000, 12000];
const IN_PROGRESS_STATUSES = new Set(['queued', 'pending', 'running', 'in_progress', 'processing']);

export const TRANSCRIPT_ACTIONS: Record<string, string> = {
  youtube: 'transcript',
  tiktok: 'transcript',
  douyin: 'transcript',
  bilibili: 'subtitles',
  twitter: 'video_transcript',
  reddit: 'post_transcript',
  facebook: 'post_transcript',
  linkedin: 'transcript',
  youku: 'transcript',
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function everyinfraRequest<T = Record<string, unknown>>(params: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  body?: Record<string, unknown>;
  autoPoll?: boolean;
}): Promise<T> {
  const idemKey =
    params.method === HttpMethod.POST
      ? `ap-${crypto.randomBytes(8).toString('hex')}`
      : undefined;

  const send = async (method: HttpMethod, path: string, body?: Record<string, unknown>, idempotencyKey?: string) => {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
      'User-Agent': 'activepieces-piece-everyinfra/0.1.0',
    };
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }
    let lastErr: unknown;
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      try {
        const res = await httpClient.sendRequest<T>({
          method,
          url: `${EVERYINFRA_API_BASE_URL}${path}`,
          headers,
          body,
        });
        return res.body;
      } catch (err: any) {
        lastErr = err;
        const status = err?.response?.status ?? err?.status;
        if (RETRYABLE_STATUSES.has(status) && attempt < RETRY_DELAYS_MS.length) {
          await sleep(RETRY_DELAYS_MS[attempt]);
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  };

  const resp: any = await send(params.method, params.path, params.body, idemKey);
  if (params.autoPoll === false) {
    return resp as T;
  }

  const jobId = resp?.job_id ?? resp?.data?.job_id;
  const status = String(resp?.status ?? resp?.data?.status ?? '').toLowerCase();
  if (typeof jobId === 'string' && jobId && (!status || IN_PROGRESS_STATUSES.has(status))) {
    const deadline = Date.now() + 240_000;
    while (Date.now() < deadline) {
      await sleep(3000);
      const poll: any = await send(HttpMethod.GET, `/api/v1/jobs/${encodeURIComponent(jobId)}`);
      const pstatus = String(poll?.status ?? poll?.data?.status ?? '').toLowerCase();
      if (pstatus && !IN_PROGRESS_STATUSES.has(pstatus)) {
        return poll as T;
      }
    }
    throw new Error(`EveryInfra async job '${jobId}' timed out`);
  }
  return resp as T;
}
