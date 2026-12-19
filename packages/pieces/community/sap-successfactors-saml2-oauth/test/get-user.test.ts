import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, createMockActionContext } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getUser, getUserHelpers } from '../src/lib/actions/get-user';

const CUSTOM_AUTH: AppConnectionType.CUSTOM_AUTH = AppConnectionType.CUSTOM_AUTH;

const AUTH = {
  type: CUSTOM_AUTH,
  access_token: 'token-1',
  props: {
    api_server_url: 'https://api4.successfactors.com',
    company_id: 'ACME',
    client_id: 'API-KEY-123',
    user_id: 'sfadmin',
    private_key: 'unused',
    certificate: undefined,
  },
};

function runGetUser(userId: string) {
  return getUser.run({ ...createMockActionContext<typeof getUser.props>({ propsValue: { user_id: userId } }), auth: AUTH });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Get User', () => {
  it('sends GET /odata/v2/User(key) with $select and $format=json and maps the result', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: {
        d: {
          __metadata: { uri: "https://api4.successfactors.com/odata/v2/User('o''brien')", type: 'SFOData.User' },
          userId: "o'brien",
          username: 'obrien',
          firstName: 'Pat',
          lastName: "O'Brien",
          defaultFullName: "Pat O'Brien",
          email: 'pat@example.com',
          status: 'active',
          empId: 'E100',
          department: 'Engineering',
          division: 'Technology',
          title: 'Engineer',
        },
      },
    });

    await expect(runGetUser(" o'brien ")).resolves.toEqual({
      user_id: "o'brien",
      username: 'obrien',
      first_name: 'Pat',
      last_name: "O'Brien",
      full_name: "Pat O'Brien",
      email: 'pat@example.com',
      status: 'active',
      employee_id: 'E100',
      department: 'Engineering',
      division: 'Technology',
      title: 'Engineer',
    });

    const [request, options] = send.mock.calls[0];
    expect(request.method).toBe(HttpMethod.GET);
    expect(request.url).toBe("https://api4.successfactors.com/odata/v2/User('o''brien')");
    expect(request.queryParams).toEqual({
      $format: 'json',
      $select: 'userId,username,firstName,lastName,defaultFullName,email,status,empId,department,division,title',
    });
    expect(request.queryParams?.['$select']).not.toContain('personIdExternal');
    expect(request.body).toBeUndefined();
    expect(request.authentication).toEqual({ type: 'BEARER_TOKEN', token: 'token-1' });
    expect(options?.dispatcher).toBeDefined();
  });

  it('turns a 404 into a clear not-found error', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError(undefined, { status: 404, responseBody: { error: { code: 'COE_NOT_FOUND', message: { lang: 'en-US', value: 'not found' } } } }),
    );
    await expect(runGetUser('ghost')).rejects.toThrow('No SAP SuccessFactors user found with user ID "ghost".');
  });

  it('surfaces the OData error message for other failures', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError(undefined, { status: 403, responseBody: { error: { code: 'COE_GENERAL_FORBIDDEN', message: { lang: 'en-US', value: 'No permission' } } } }),
    );
    await expect(runGetUser('u1')).rejects.toThrow('No permission (COE_GENERAL_FORBIDDEN)');
  });

  it('rejects a blank user ID before calling the API', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest');
    await expect(runGetUser('   ')).rejects.toThrow('User ID is required.');
    expect(send).not.toHaveBeenCalled();
  });

  it('normalizes missing or non-string fields to null', () => {
    expect(getUserHelpers.mapSuccessFactorsUser(getUserHelpers.readUser({ d: { userId: '1', email: null, status: 5 } }))).toEqual({
      user_id: '1',
      username: null,
      first_name: null,
      last_name: null,
      full_name: null,
      email: null,
      status: null,
      employee_id: null,
      department: null,
      division: null,
      title: null,
    });
  });

  it('rejects a response without the OData d wrapper', () => {
    expect(() => getUserHelpers.readUser({ value: [] })).toThrow('unexpected response');
  });

  it('declares metadata for agents and an output schema that matches run()', () => {
    expect(getUser.classification).toBe('READ');
    expect(getUser.aiMetadata?.idempotent).toBe(true);
    const keys = (getUser.outputSchema?.fields ?? []).map((field) => field.key).sort();
    expect(keys).toEqual(Object.keys(getUserHelpers.mapSuccessFactorsUser({})).sort());
  });
});
