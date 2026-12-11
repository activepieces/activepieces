import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, AppConnectionValueForAuthProperty, InputPropertyMap, StaticPropsValue } from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { clerkfield } from '../src';
import { clerkfieldAuth } from '../src/lib/auth';
import { getCoverageAction } from '../src/lib/actions/get-coverage';
import { searchLenderAction } from '../src/lib/actions/search-lender';
import { searchLiensAction } from '../src/lib/actions/search-liens';
import { verifyBusinessAction } from '../src/lib/actions/verify-business';

const auth: AppConnectionValueForAuthProperty<typeof clerkfieldAuth> = {
  type: AppConnectionType.SECRET_TEXT,
  secret_text: 'cf_live_test',
};

afterEach(() => {
  vi.restoreAllMocks();
});

function context<Props extends InputPropertyMap>({ propsValue }: { propsValue: StaticPropsValue<Props> }) {
  return { ...createMockActionContext<Props>({ propsValue }), auth };
}

function respondWith({ status, body }: { status: number; body: unknown }) {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status, headers: {}, body });
}

function rejectWith({ status, body }: { status: number; body: unknown }) {
  return vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({}, { status, responseBody: body }));
}

function verifyProps(values: Partial<StaticPropsValue<typeof verifyBusinessAction.props>>): StaticPropsValue<typeof verifyBusinessAction.props> {
  return { business_name: undefined, state: 'FL', owner: undefined, min_months: undefined, entity_id: undefined, include_liens: undefined, include_ofac: undefined, ...values };
}

function lienProps(values: Partial<StaticPropsValue<typeof searchLiensAction.props>>): StaticPropsValue<typeof searchLiensAction.props> {
  return { state: 'FL', search_by: 'debtor', name: '', include_inactive: undefined, widen: undefined, ...values };
}

function lenderProps(values: Partial<StaticPropsValue<typeof searchLenderAction.props>>): StaticPropsValue<typeof searchLenderAction.props> {
  return { lender_name: '', states: undefined, include_inactive: undefined, ...values };
}

function validate(key: string) {
  const validator = clerkfieldAuth.validate;
  if (!validator) {
    throw new Error('clerkfieldAuth has no validate');
  }
  return validator({ auth: key, server: { apiUrl: 'http://localhost:3000/', publicUrl: 'http://localhost:4200/', mintOidcToken: async () => '' } });
}

describe('piece', () => {
  it('registers every action', () => {
    expect(Object.keys(clerkfield.actions()).sort()).toEqual(['custom_api_call', 'get_coverage', 'search_lender', 'search_liens', 'verify_business']);
  });
});

describe('connection check', () => {
  it('calls GET /v1/account/me with the key as a bearer token', async () => {
    const spy = respondWith({ status: 200, body: { org: { id: 'o1', name: 'Acme Funding' }, via: 'key' } });
    await expect(validate('cf_live_good')).resolves.toEqual({ valid: true });
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.GET,
      url: 'https://clerkfield.com/v1/account/me',
      authentication: { token: 'cf_live_good' },
    });
  });

  it('rejects a 401 with the key message', async () => {
    rejectWith({ status: 401, body: { error: 'Sign in, or send an API key as "Authorization: Bearer <key>".' } });
    await expect(validate('cf_live_bad')).resolves.toEqual({ valid: false, error: expect.stringMatching(/^Invalid Clerkfield API key/) });
  });
});

describe('Verify Business', () => {
  it('sends the name, state and options with wait, and returns the answer', async () => {
    const answer = { verdict: 'pass', match: { legalName: 'DIY AUTOMOTIVE LLC' } };
    const spy = respondWith({ status: 200, body: answer });
    const result = await verifyBusinessAction.run(
      context<typeof verifyBusinessAction.props>({ propsValue: verifyProps({ business_name: ' DIY Automotive LLC ', state: 'FL', owner: 'Eric Vonfricken', min_months: 12, include_liens: true, include_ofac: true }) }),
    );
    expect(result).toEqual(answer);
    const request = spy.mock.calls[0][0];
    expect(request.url).toBe('https://clerkfield.com/v1/business-check');
    expect(request.queryParams).toEqual({ name: 'DIY Automotive LLC', state: 'FL', owner: 'Eric Vonfricken', min_months: '12', include: 'liens,ofac', wait: '20' });
  });

  it('sends only the entity number when one is given', async () => {
    const spy = respondWith({ status: 200, body: {} });
    await verifyBusinessAction.run(context<typeof verifyBusinessAction.props>({ propsValue: verifyProps({ business_name: 'Acme', entity_id: 'L12000012345', state: 'FL' }) }));
    expect(spy.mock.calls[0][0].queryParams).toEqual({ id: 'L12000012345', state: 'FL', wait: '20' });
  });

  it('needs a name or an entity number', async () => {
    const spy = respondWith({ status: 200, body: {} });
    await expect(verifyBusinessAction.run(context<typeof verifyBusinessAction.props>({ propsValue: verifyProps({ state: 'FL' }) }))).rejects.toThrow(/Business Name/);
    expect(spy).not.toHaveBeenCalled();
  });

  it('repeats the request on 202 still_searching until the result is ready', async () => {
    const spy = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValueOnce({ status: 202, headers: {}, body: { error: 'Still searching', code: 'still_searching', retry_after_seconds: 1 } })
      .mockResolvedValueOnce({ status: 200, headers: {}, body: { verdict: 'review' } });
    const result = await verifyBusinessAction.run(context<typeof verifyBusinessAction.props>({ propsValue: verifyProps({ business_name: 'Acme', state: 'TX' }) }));
    expect(result).toEqual({ verdict: 'review' });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[1][0].queryParams).toEqual(spy.mock.calls[0][0].queryParams);
  });

  it("explains a state that isn't covered", async () => {
    rejectWith({ status: 422, body: { error: 'Not covered', supported: ['FL'] } });
    await expect(verifyBusinessAction.run(context<typeof verifyBusinessAction.props>({ propsValue: verifyProps({ business_name: 'Acme', state: 'FL' }) }))).rejects.toThrow(
      /Get Coverage/,
    );
  });
});

describe('Search UCC Liens', () => {
  it('searches by business with widen and include_inactive', async () => {
    const spy = respondWith({ status: 200, body: { summary: { active: 1 }, filings: [] } });
    await searchLiensAction.run(context<typeof searchLiensAction.props>({ propsValue: lienProps({ state: 'FL', search_by: 'debtor', name: 'Acme LLC', include_inactive: false }) }));
    const request = spy.mock.calls[0][0];
    expect(request.url).toBe('https://clerkfield.com/v1/liens');
    expect(request.queryParams).toEqual({ state: 'FL', debtor: 'Acme LLC', include_inactive: 'false', widen: 'true', wait: '20' });
  });

  it('searches by lender with secured_party and no widen', async () => {
    const spy = respondWith({ status: 200, body: {} });
    await searchLiensAction.run(context<typeof searchLiensAction.props>({ propsValue: lienProps({ state: 'CT', search_by: 'secured_party', name: 'Pearl Capital' }) }));
    expect(spy.mock.calls[0][0].queryParams).toEqual({ state: 'CT', secured_party: 'Pearl Capital', include_inactive: 'true', wait: '20' });
  });

  it('passes on the filing-number-only answer', async () => {
    rejectWith({ status: 422, body: { error: 'Search by filing number only', code: 'filing_number_only' } });
    await expect(
      searchLiensAction.run(context<typeof searchLiensAction.props>({ propsValue: lienProps({ state: 'MN', search_by: 'debtor', name: 'Acme' }) })),
    ).rejects.toThrow(/file number/);
  });
});

describe('Search Lender Across States', () => {
  it('sends the lender and the chosen states without wait', async () => {
    const spy = respondWith({ status: 200, body: { summary: { total: 3 } } });
    const result = await searchLenderAction.run(
      context<typeof searchLenderAction.props>({ propsValue: lenderProps({ lender_name: 'Pearl Capital', states: ['FL', 'CT'] }) }),
    );
    expect(result).toEqual({ summary: { total: 3 } });
    const request = spy.mock.calls[0][0];
    expect(request.url).toBe('https://clerkfield.com/v1/lender-search');
    expect(request.queryParams).toEqual({ secured_party: 'Pearl Capital', states: 'FL,CT', include_inactive: 'true' });
    expect(request.timeout).toBe(300000);
  });

  it('leaves states out when none are chosen', async () => {
    const spy = respondWith({ status: 200, body: {} });
    await searchLenderAction.run(context<typeof searchLenderAction.props>({ propsValue: lenderProps({ lender_name: 'Pearl Capital', include_inactive: false }) }));
    expect(spy.mock.calls[0][0].queryParams).toEqual({ secured_party: 'Pearl Capital', include_inactive: 'false' });
  });
});

describe('Get Coverage', () => {
  const coverage = [
    { state: 'FL', business_check_available: true },
    { state: 'CA', business_check_available: true },
  ];

  it('returns every state', async () => {
    const spy = respondWith({ status: 200, body: coverage });
    await expect(getCoverageAction.run(context<typeof getCoverageAction.props>({ propsValue: { state: undefined } }))).resolves.toEqual(coverage);
    expect(spy.mock.calls[0][0].url).toBe('https://clerkfield.com/v1/coverage');
  });

  it('returns one state when one is picked', async () => {
    respondWith({ status: 200, body: coverage });
    await expect(getCoverageAction.run(context<typeof getCoverageAction.props>({ propsValue: { state: 'CA' } }))).resolves.toEqual([coverage[1]]);
  });
});
