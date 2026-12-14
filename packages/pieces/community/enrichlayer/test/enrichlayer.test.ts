import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, httpClient } from '@activepieces/pieces-common';
import { createMockActionContext, InputPropertyMap } from '@activepieces/pieces-framework';
import { EnrichlayerApiError, enrichlayerApiCall } from '../src/lib/common/client';
import { enrichlayerAuth } from '../src/lib/auth';
import { getPersonProfile } from '../src/lib/actions/get-person-profile';
import { getCompanyLookup } from '../src/lib/actions/get-company-lookup';
import { getPersonLookup } from '../src/lib/actions/get-person-lookup';
import { getCreditBalance } from '../src/lib/actions/get-credit-balance';
import { getEmployeeCount } from '../src/lib/actions/get-employee-count';
import { getCompanySearch } from '../src/lib/actions/get-company-search';
import { getPersonalEmail } from '../src/lib/actions/get-personal-email';
import { getPersonalContact } from '../src/lib/actions/get-personal-contact';
import { getEmployeeListing } from '../src/lib/actions/get-employee-listing';
import { getStudentListing } from '../src/lib/actions/get-student-listing';

function mockSuccess({ body }: { body: unknown }) {
  return vi
    .spyOn(httpClient, 'sendRequest')
    .mockResolvedValue({ status: 200, headers: {}, body });
}

function mockFailure({ status, body }: { status: number; body: unknown }) {
  return vi
    .spyOn(httpClient, 'sendRequest')
    .mockRejectedValue(new HttpError({}, { status, responseBody: body }));
}

function runAction({
  action,
  propsValue,
}: {
  action: { run: unknown };
  propsValue: Record<string, unknown>;
}): Promise<unknown> {
  const base = createMockActionContext<InputPropertyMap>({ propsValue: {} });
  const runFn = action.run;
  if (typeof runFn !== 'function') {
    throw new Error('action has no run');
  }
  return Promise.resolve(
    Reflect.apply(runFn, action, [
      { ...base, propsValue, auth: { type: 'SECRET_TEXT', secret_text: 'key-123' } },
    ]),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('enrichlayerApiCall', () => {
  it('drops empty params and sends bearer auth to the base URL', async () => {
    const spy = mockSuccess({ body: { credit_balance: 5 } });
    const result = await enrichlayerApiCall({
      apiKey: ' key-123 ',
      path: '/api/v2/company',
      queryParams: { url: 'https://x', extra: undefined, blank: '  ', keep: ' a ' },
    });
    expect(result).toEqual({ credit_balance: 5 });
    const request = spy.mock.calls[0][0];
    expect(request.url).toBe('https://enrichlayer.com/api/v2/company');
    expect(request.queryParams).toEqual({ url: 'https://x', keep: 'a' });
    expect(request.authentication).toEqual({ type: 'BEARER_TOKEN', token: 'key-123' });
    expect(request.headers).toEqual({ Accept: 'application/json' });
  });

  it.each([
    [401, 'API key is invalid'],
    [403, 'out of credits or the API key is disabled'],
    [404, 'no matching record'],
    [429, 'rate limit'],
    [503, 'not charged'],
  ])('maps status %i to a clear message', async (status, text) => {
    mockFailure({ status, body: { description: 'vendor says no' } });
    const error = await enrichlayerApiCall({ apiKey: 'k', path: '/api/v2/x', queryParams: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EnrichlayerApiError);
    if (error instanceof EnrichlayerApiError) {
      expect(error.message).toContain(text);
      expect(error.message).toContain(`status ${status}`);
      expect(error.message).toContain('vendor says no');
      expect(error.httpStatus).toBe(status);
      expect(error.responseBody).toEqual({ description: 'vendor says no' });
    }
  });

  it('maps network errors without a status', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new Error('ECONNRESET'));
    await expect(
      enrichlayerApiCall({ apiKey: 'k', path: '/api/v2/x', queryParams: {} }),
    ).rejects.toThrow('could not be completed: ECONNRESET');
  });
});

describe('auth validate', () => {
  const validate = enrichlayerAuth.validate;
  if (!validate) {
    throw new Error('validate missing');
  }
  const call = (auth: string): Promise<unknown> =>
    Promise.resolve(Reflect.apply(validate, undefined, [{ auth, server: { apiUrl: '', publicUrl: '' } }]));

  it('accepts a working key', async () => {
    mockSuccess({ body: { credit_balance: 1 } });
    expect(await call('k')).toEqual({ valid: true });
  });

  it('reports an invalid key on 401', async () => {
    mockFailure({ status: 401, body: {} });
    expect(await call('k')).toEqual({ valid: false, error: expect.stringContaining('Invalid API key') });
  });

  it('reports credits on 403', async () => {
    mockFailure({ status: 403, body: {} });
    expect(await call('k')).toEqual({ valid: false, error: expect.stringContaining('out of credits') });
  });
});

describe('input validation', () => {
  it('Get Person Profile rejects zero or two URLs before any request', async () => {
    const spy = mockSuccess({ body: {} });
    await expect(runAction({ action: getPersonProfile, propsValue: {} })).rejects.toThrow('exactly one');
    await expect(
      runAction({ action: getPersonProfile, propsValue: { profile_url: 'a', twitter_profile_url: 'b' } }),
    ).rejects.toThrow('exactly one');
    expect(spy).not.toHaveBeenCalled();
  });

  it('Get Person Profile sends a single URL', async () => {
    const spy = mockSuccess({ body: { full_name: 'X' } });
    await runAction({ action: getPersonProfile, propsValue: { facebook_profile_url: 'https://facebook.com/x' } });
    expect(spy.mock.calls[0][0].queryParams).toEqual({ facebook_profile_url: 'https://facebook.com/x' });
  });

  it('Look Up Company requires name or domain', async () => {
    const spy = mockSuccess({ body: {} });
    await expect(runAction({ action: getCompanyLookup, propsValue: { company_location: 'us' } })).rejects.toThrow(
      'Company Name or a Company Domain',
    );
    expect(spy).not.toHaveBeenCalled();
    await runAction({ action: getCompanyLookup, propsValue: { company_domain: 'stripe.com' } });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('Look Up Person rejects blank first name or company', async () => {
    const spy = mockSuccess({ body: {} });
    await expect(
      runAction({ action: getPersonLookup, propsValue: { first_name: ' ', company_domain: 'x.com' } }),
    ).rejects.toThrow('First Name');
    await expect(
      runAction({ action: getPersonLookup, propsValue: { first_name: 'Bill', company_domain: '' } }),
    ).rejects.toThrow('Company Name or Domain');
    expect(spy).not.toHaveBeenCalled();
  });

  it('Get Credit Balance returns the vendor body', async () => {
    mockSuccess({ body: { credit_balance: 42 } });
    expect(await runAction({ action: getCreditBalance, propsValue: {} })).toEqual({ credit_balance: 42 });
  });

  it('Get Employee Count sends if-present by default and rejects if-recent without estimate', async () => {
    const spy = mockSuccess({ body: { total_employee: 1 } });
    await runAction({ action: getEmployeeCount, propsValue: { url: 'https://x' } });
    expect(spy.mock.calls[0][0].queryParams).toEqual({ url: 'https://x', use_cache: 'if-present' });
    await expect(
      runAction({ action: getEmployeeCount, propsValue: { url: 'https://x', use_cache: 'if-recent' } }),
    ).rejects.toThrow('If Recent');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it.each(['abc', '1.5', '-3', '1e3'])('Company Search rejects page size %s before any request', async (pageSize) => {
    const spy = mockSuccess({ body: {} });
    await expect(runAction({ action: getCompanySearch, propsValue: { page_size: pageSize } })).rejects.toThrow(
      'Page Size must be a whole number of 0 or more',
    );
    expect(spy).not.toHaveBeenCalled();
  });

  it('sends large page sizes and enrich combinations unchanged for the vendor to handle', async () => {
    const spy = mockSuccess({ body: {} });
    await runAction({ action: getCompanySearch, propsValue: { page_size: '500' } });
    await runAction({ action: getCompanySearch, propsValue: { page_size: '0' } });
    await runAction({ action: getCompanySearch, propsValue: { page_size: '100', enrich_profiles: 'enrich' } });
    await runAction({ action: getEmployeeListing, propsValue: { url: 'https://x', page_size: '9999', enrich_profiles: 'enrich' } });
    await runAction({ action: getStudentListing, propsValue: { page_size: '200001' } });
    expect(spy.mock.calls.map((call) => call[0].queryParams?.['page_size'])).toEqual(['500', '0', '100', '9999', '200001']);
  });

  it('Personal Email and Personal Contact accept 0 (no limit) and reject non-numbers', async () => {
    const spy = mockSuccess({ body: {} });
    await runAction({ action: getPersonalEmail, propsValue: { profile_url: 'https://x', page_size: '0' } });
    await runAction({ action: getPersonalContact, propsValue: { profile_url: 'https://x', page_size: '0' } });
    expect(spy.mock.calls[0][0].queryParams).toEqual({ profile_url: 'https://x', page_size: '0' });
    expect(spy.mock.calls[1][0].queryParams).toEqual({ profile_url: 'https://x', page_size: '0' });
    await expect(
      runAction({ action: getPersonalEmail, propsValue: { profile_url: 'https://x', page_size: '-1' } }),
    ).rejects.toThrow('Page Size must be a whole number of 0 or more');
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('Personal Email and Personal Contact require at least one URL and send every filled URL', async () => {
    const spy = mockSuccess({ body: {} });
    await expect(runAction({ action: getPersonalEmail, propsValue: {} })).rejects.toThrow(
      'Provide a Profile URL, Twitter/X Profile URL or Facebook Profile URL.',
    );
    await expect(runAction({ action: getPersonalContact, propsValue: { profile_url: ' ' } })).rejects.toThrow(
      'Provide a Profile URL',
    );
    expect(spy).not.toHaveBeenCalled();
    await runAction({ action: getPersonalContact, propsValue: { profile_url: 'a', facebook_profile_url: 'b' } });
    expect(spy.mock.calls[0][0].queryParams).toEqual({ profile_url: 'a', facebook_profile_url: 'b' });
  });

  it('includes the network error cause', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new Error('fetch failed', { cause: { code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND enrichlayer.com' } }),
    );
    await expect(
      enrichlayerApiCall({ apiKey: 'k', path: '/api/v2/x', queryParams: {} }),
    ).rejects.toThrow('fetch failed (ENOTFOUND getaddrinfo ENOTFOUND enrichlayer.com)');
  });

  it('sends a valid page size trimmed', async () => {
    const spy = mockSuccess({ body: {} });
    await runAction({ action: getCompanySearch, propsValue: { page_size: ' 25 ' } });
    expect(spy.mock.calls[0][0].queryParams).toEqual({ page_size: '25' });
  });
});
