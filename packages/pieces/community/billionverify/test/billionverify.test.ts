import { HttpError, httpClient, HttpRequest } from '@activepieces/pieces-common';
import { createHmac } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDomainSearchAction } from '../src/lib/actions/create-domain-search';
import { getDomainSearchAction } from '../src/lib/actions/get-domain-search';
import { getFileVerificationAction } from '../src/lib/actions/get-file-verification';
import { verifyEmailAction } from '../src/lib/actions/verify-email';
import { verifyEmailFileAction } from '../src/lib/actions/verify-email-file';
import { verifyEmailsAction } from '../src/lib/actions/verify-emails';
import { billionverifyAuth } from '../src/lib/auth';
import { domainSearchCompletedTrigger } from '../src/lib/triggers/domain-search-completed';
import { fileVerificationCompletedTrigger } from '../src/lib/triggers/file-verification-completed';
import { lowCreditBalanceTrigger } from '../src/lib/triggers/low-credit-balance';

const API_KEY = 'bv_test_key';
const SECRET = 'whsec_test';
const sendRequest = vi.fn();

beforeEach(() => {
  sendRequest.mockReset();
  vi.spyOn(httpClient, 'sendRequest').mockImplementation((request) =>
    sendRequest(request)
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function ok(data: unknown) {
  return { status: 200, headers: {}, body: { success: true, code: '0', message: 'Success', data } };
}

function httpError(status: number, message = 'error') {
  return new HttpError({}, {
    status,
    responseBody: { success: false, message, error: { message } },
  });
}

function request(call = 0): HttpRequest {
  return sendRequest.mock.calls[call][0];
}

function memoryStore(initial: Record<string, unknown> = {}) {
  const map = new Map<string, unknown>(Object.entries(initial));
  return {
    map,
    put: async (key: string, value: unknown) => {
      map.set(key, value);
      return value;
    },
    get: async (key: string) => map.get(key) ?? null,
    delete: async (key: string) => {
      map.delete(key);
    },
  };
}

function runAction<T extends { run: (ctx: never) => unknown }>(
  action: T,
  propsValue: Record<string, unknown>,
  extra: Record<string, unknown> = {}
) {
  return action.run({
    auth: { secret_text: API_KEY },
    propsValue,
    ...extra,
  } as never);
}

describe('auth', () => {
  const validate = (auth: string) =>
    billionverifyAuth.validate!({ auth, server: {} as never });

  it('accepts a key that the credits endpoint accepts, sent as BV-API-KEY', async () => {
    sendRequest.mockResolvedValue(ok({ credits_balance: 10 }));
    expect(await validate(API_KEY)).toEqual({ valid: true });
    expect(request().url).toBe('https://api.billionverify.com/v1/credits');
    expect(request().headers).toEqual({ 'BV-API-KEY': API_KEY });
  });

  it('reports a rejected key as invalid', async () => {
    sendRequest.mockRejectedValue(httpError(401));
    expect(await validate(API_KEY)).toEqual({ valid: false, error: 'Invalid API key.' });
  });

  it('does not call the key invalid when the API is unreachable', async () => {
    sendRequest.mockRejectedValue(new Error('ECONNRESET'));
    const result = await validate(API_KEY);
    expect(result).toHaveProperty('error', expect.stringContaining('Could not reach'));
  });
});

describe('client', () => {
  it('retries a rate-limited request and then succeeds', async () => {
    vi.useFakeTimers();
    sendRequest
      .mockRejectedValueOnce(httpError(429))
      .mockResolvedValueOnce(ok({ email: 'a@b.co', status: 'valid' }));
    const pending = runAction(verifyEmailAction, { email: 'a@b.co' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toMatchObject({ status: 'valid' });
    expect(sendRequest).toHaveBeenCalledTimes(2);
  });

  it('turns API errors into a readable message', async () => {
    sendRequest.mockRejectedValue(httpError(402, 'Your account has insufficient credits.'));
    await expect(runAction(verifyEmailAction, { email: 'a@b.co' })).rejects.toThrow(
      'BillionVerify returned HTTP 402: Your account has insufficient credits.'
    );
  });
});

describe('verify email', () => {
  it('posts the options and returns a flat result', async () => {
    sendRequest.mockResolvedValue(
      ok({
        email: 'jane@example.com',
        status: 'valid',
        mx_records: ['mx1.example.com', 'mx2.example.com'],
        domain_reputation: { is_listed: false, blacklists: [] },
        suggestion: null,
      })
    );
    const result = await runAction(verifyEmailAction, {
      email: ' jane@example.com ',
      checkSmtp: false,
      forceRefresh: true,
      includeDomainReputation: false,
    });
    expect(request().url).toBe('https://api.billionverify.com/v1/verify/single');
    expect(request().body).toEqual({
      email: 'jane@example.com',
      check_smtp: false,
      force_refresh: true,
      include_domain_reputation: false,
    });
    expect(result).toEqual({
      email: 'jane@example.com',
      status: 'valid',
      mx_records: 'mx1.example.com, mx2.example.com',
      domain_reputation_is_listed: false,
      domain_reputation_blacklists: '',
      suggestion: null,
    });
  });
});

describe('verify emails', () => {
  it('splits items into addresses and returns rows with the same keys', async () => {
    sendRequest.mockResolvedValue(
      ok({
        results: [
          { email: 'a@x.co', status: 'valid', reason: 'smtp_deliverable' },
          { email: 'b@x.co', status: 'invalid' },
        ],
        total_emails: 2,
        valid_emails: 1,
        invalid_emails: 1,
        deliverability_buckets: { strict_deliverable: 1 },
      })
    );
    const result = await runAction(verifyEmailsAction, {
      emails: ['a@x.co, b@x.co', '  '],
    });
    expect(request().body).toMatchObject({ emails: ['a@x.co', 'b@x.co'] });
    expect(result).toEqual({
      total_emails: 2,
      valid_emails: 1,
      invalid_emails: 1,
      deliverability_buckets_strict_deliverable: 1,
      results: [
        { email: 'a@x.co', status: 'valid', reason: 'smtp_deliverable' },
        { email: 'b@x.co', status: 'invalid', reason: null },
      ],
    });
  });

  it('refuses more than 50 addresses before calling the API', async () => {
    const emails = Array.from({ length: 51 }, (_, i) => `u${i}@x.co`);
    await expect(runAction(verifyEmailsAction, { emails })).rejects.toThrow('At most 50');
    expect(sendRequest).not.toHaveBeenCalled();
  });
});

describe('verify email file', () => {
  it('uploads the file as multipart form data with the chosen options', async () => {
    sendRequest.mockResolvedValue(ok({ task_id: 'job-1', status: 'pending' }));
    const result = await runAction(verifyEmailFileAction, {
      file: { filename: 'list.csv', extension: 'csv', data: Buffer.from('email\na@x.co\n') },
      emailColumn: 'email',
      preserveOriginal: false,
      checkSmtp: true,
    });
    const body = request().body as FormData;
    expect(request().url).toBe('https://api.billionverify.com/v1/verify/file');
    expect(body.get('email_column')).toBe('email');
    expect(body.get('preserve_original')).toBe('false');
    expect(body.get('check_smtp')).toBe('true');
    const file = body.get('file') as File;
    expect(file.name).toBe('list.csv');
    expect(await file.text()).toBe('email\na@x.co\n');
    expect(result).toEqual({ task_id: 'job-1', status: 'pending' });
  });
});

describe('get file verification', () => {
  const finishedJob = {
    task_id: 'job-1',
    file_name: 'list.csv',
    status: 'completed',
    result_download_available: true,
    direct_download_url: 'https://download.example.com/results_job-1.xlsx?signature=abc',
    deliverability_buckets: { strict_deliverable: 3 },
  };

  it('passes the wait time and returns a flat status', async () => {
    sendRequest.mockResolvedValue(ok({ ...finishedJob, status: 'running' }));
    const result = await runAction(getFileVerificationAction, { jobId: 'job-1', waitSeconds: 500 });
    expect(request().url).toBe('https://api.billionverify.com/v1/verify/file/job-1');
    expect(request().queryParams).toEqual({ timeout: '90' });
    expect(result).toMatchObject({ status: 'running', deliverability_buckets_strict_deliverable: 3 });
  });

  it('downloads only the chosen statuses through the API and stores the file', async () => {
    sendRequest
      .mockResolvedValueOnce(ok(finishedJob))
      .mockResolvedValueOnce({ status: 200, headers: {}, body: Buffer.from('email,status\n') });
    const write = vi.fn().mockResolvedValue('file://result.csv');
    const result = await runAction(
      getFileVerificationAction,
      { jobId: 'job-1', includeResultFile: true, resultStatuses: ['valid', 'catchall'] },
      { files: { write } }
    );
    expect(request(1).url).toBe('https://api.billionverify.com/v1/verify/file/job-1/results');
    expect(request(1).queryParams).toEqual({ valid: 'true', catchall: 'true' });
    expect(request(1).headers).toEqual({ 'BV-API-KEY': API_KEY });
    expect(write).toHaveBeenCalledWith({
      fileName: 'billionverify-job-1.csv',
      data: Buffer.from('email,status\n'),
    });
    expect(result).toMatchObject({ result_file: 'file://result.csv' });
  });

  it('fetches the full file from the pre-signed link without the API key', async () => {
    sendRequest
      .mockResolvedValueOnce(ok(finishedJob))
      .mockResolvedValueOnce({ status: 200, headers: {}, body: Buffer.from('xlsx') });
    const write = vi.fn().mockResolvedValue('file://result.xlsx');
    await runAction(
      getFileVerificationAction,
      { jobId: 'job-1', includeResultFile: true },
      { files: { write } }
    );
    expect(request(1).url).toBe(finishedJob.direct_download_url);
    expect(request(1).headers).toBeUndefined();
    expect(write.mock.calls[0][0].fileName).toBe('billionverify-job-1.xlsx');
  });

  it('refuses an empty job instead of calling the list endpoint', async () => {
    await expect(runAction(getFileVerificationAction, { jobId: ' ' })).rejects.toThrow('Choose a file verification job.');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('refuses to download the results of an unfinished job', async () => {
    sendRequest.mockResolvedValue(ok({ ...finishedJob, status: 'processing' }));
    await expect(
      runAction(getFileVerificationAction, { jobId: 'job-1', includeResultFile: true }, { files: { write: vi.fn() } })
    ).rejects.toThrow('the job is processing');
  });
});

describe('domain search', () => {
  it('strips the protocol and path from the domain', async () => {
    sendRequest.mockResolvedValue(ok({ search_id: 'dsr_1', status: 'queued' }));
    await runAction(createDomainSearchAction, {
      domain: 'https://example.com/about',
      maxEmails: 20,
      includeRoleBased: false,
    });
    expect(request().url).toBe('https://api.billionverify.com/v1/domain/search');
    expect(request().body).toEqual({
      domain: 'example.com',
      max_emails: 20,
      include_role_based: false,
      max_pages: undefined,
    });
  });

  it('rejects a Max Emails value outside 1 to 200', async () => {
    await expect(
      runAction(createDomainSearchAction, { domain: 'example.com', maxEmails: 500 })
    ).rejects.toThrow('from 1 to 200');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('refuses an empty search ID instead of calling the list endpoint', async () => {
    await expect(runAction(getDomainSearchAction, { searchId: '' })).rejects.toThrow('Enter the Search ID');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('returns the search summary and one flat row per email', async () => {
    sendRequest.mockResolvedValue(
      ok({
        search_id: 'dsr_1',
        status: 'completed',
        domain: 'example.com',
        credits_charged: 10,
        result: {
          returned: 2,
          warnings: ['robots_partial'],
          crawl_report: { pages_fetched: 12 },
          emails: [
            { email: 'jane@example.com', first_name: 'Jane', sources: ['a', 'b'] },
            { email: 'info@example.com', role_based: true },
          ],
        },
      })
    );
    const result = await runAction(getDomainSearchAction, { searchId: ' dsr_1 ' });
    expect(request().url).toBe('https://api.billionverify.com/v1/domain/search/dsr_1');
    expect(result).toEqual({
      search_id: 'dsr_1',
      status: 'completed',
      domain: 'example.com',
      credits_charged: 10,
      returned: 2,
      warnings: 'robots_partial',
      crawl_report_pages_fetched: 12,
      emails: [
        { email: 'jane@example.com', first_name: 'Jane', sources: 'a, b', role_based: null },
        { email: 'info@example.com', first_name: null, sources: null, role_based: true },
      ],
    });
  });
});

describe('webhook triggers', () => {
  const WEBHOOK_URL = 'https://cloud.activepieces.com/api/v1/webhooks/flow123';

  function triggerContext(store: ReturnType<typeof memoryStore>, payload?: unknown) {
    return {
      auth: { secret_text: API_KEY },
      webhookUrl: WEBHOOK_URL,
      store,
      payload,
      propsValue: {},
    } as never;
  }

  function signed(body: unknown, { secret = SECRET, timestamp = Math.floor(Date.now() / 1000) } = {}) {
    const rawBody = JSON.stringify(body);
    const signature = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
    return {
      body,
      rawBody,
      headers: {
        'x-webhook-signature': `sha256=${signature}`,
        'x-webhook-timestamp': String(timestamp),
      },
      queryParams: {},
    };
  }

  it('registers one webhook for its event and stores its secret', async () => {
    const store = memoryStore();
    sendRequest.mockResolvedValue(ok({ id: 'wh_1', secret: SECRET }));
    await fileVerificationCompletedTrigger.onEnable(triggerContext(store));
    expect(request().url).toBe('https://api.billionverify.com/v1/webhooks');
    expect(request().body).toEqual({ url: WEBHOOK_URL, events: ['file.completed'] });
    expect(store.map.get('billionverify_webhook')).toEqual({ id: 'wh_1', secret: SECRET });
  });

  it('deletes a webhook left behind before registering a new one', async () => {
    const store = memoryStore({ billionverify_webhook: { id: 'wh_old', secret: 'old' } });
    sendRequest
      .mockResolvedValueOnce(ok({ webhook_id: 'wh_old' }))
      .mockResolvedValueOnce(ok({ id: 'wh_new', secret: SECRET }));
    await domainSearchCompletedTrigger.onEnable(triggerContext(store));
    expect(request(0).method).toBe('DELETE');
    expect(request(0).url).toBe('https://api.billionverify.com/v1/webhooks/wh_old');
    expect(request(1).body).toEqual({ url: WEBHOOK_URL, events: ['domain_search.completed'] });
    expect(store.map.get('billionverify_webhook')).toEqual({ id: 'wh_new', secret: SECRET });
  });

  it('treats a webhook already deleted in BillionVerify as removed', async () => {
    const store = memoryStore({ billionverify_webhook: { id: 'wh_1', secret: SECRET } });
    sendRequest.mockRejectedValue(httpError(404));
    await fileVerificationCompletedTrigger.onDisable(triggerContext(store));
    expect(store.map.has('billionverify_webhook')).toBe(false);
  });

  it('emits a signed delivery of its event as a flat record', async () => {
    const store = memoryStore({ billionverify_webhook: { id: 'wh_1', secret: SECRET } });
    const body = {
      event: 'domain_search.completed',
      timestamp: '2026-02-04T10:32:05Z',
      data: { search_id: 'dsr_1', status: 'completed_with_warning', warnings: ['crawl_blocked'] },
    };
    const events = await domainSearchCompletedTrigger.run(triggerContext(store, signed(body)));
    expect(events).toEqual([
      {
        event: 'domain_search.completed',
        event_timestamp: '2026-02-04T10:32:05Z',
        search_id: 'dsr_1',
        status: 'completed_with_warning',
        warnings: 'crawl_blocked',
      },
    ]);
  });

  it('ignores deliveries with a wrong signature, an old timestamp or another event', async () => {
    const store = memoryStore({ billionverify_webhook: { id: 'wh_1', secret: SECRET } });
    const body = { event: 'file.completed', timestamp: 't', data: { job_id: 'job-1' } };
    const run = (payload: unknown) =>
      fileVerificationCompletedTrigger.run(triggerContext(store, payload));
    expect(await run(signed(body, { secret: 'wrong' }))).toEqual([]);
    expect(await run(signed(body, { timestamp: Math.floor(Date.now() / 1000) - 3600 }))).toEqual([]);
    expect(await run({ ...signed(body), rawBody: undefined })).toEqual([]);
    expect(await run(signed({ ...body, event: 'file.failed' }))).toEqual([]);
    expect(await run(signed(body))).toHaveLength(1);
  });
});

describe('low credit balance trigger', () => {
  function pollContext(store: ReturnType<typeof memoryStore>, threshold: number) {
    return {
      auth: { secret_text: API_KEY },
      store,
      propsValue: { threshold },
    } as never;
  }

  const credits = (balance: number, added: number) =>
    ok({ account_id: 'acc', credits_balance: balance, credits_added: added });

  it('fires once per drop below the threshold, and again after a top-up', async () => {
    const store = memoryStore();
    sendRequest.mockResolvedValueOnce(credits(5000, 10000));
    expect(await lowCreditBalanceTrigger.run(pollContext(store, 1000))).toEqual([]);

    sendRequest.mockResolvedValueOnce(credits(900, 10000));
    expect(await lowCreditBalanceTrigger.run(pollContext(store, 1000))).toHaveLength(1);

    sendRequest.mockResolvedValueOnce(credits(800, 10000));
    expect(await lowCreditBalanceTrigger.run(pollContext(store, 1000))).toEqual([]);

    sendRequest.mockResolvedValueOnce(credits(500, 20000));
    expect(await lowCreditBalanceTrigger.run(pollContext(store, 1000))).toHaveLength(1);
  });
});
