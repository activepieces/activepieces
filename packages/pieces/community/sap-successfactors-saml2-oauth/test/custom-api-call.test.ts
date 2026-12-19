import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, createMockActionContext } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { successFactorsCustomApiCall } from '../src/lib/actions/custom-api-call';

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

function runCustomApiCall({ url, headers = {} }: { url: string; headers?: Record<string, string> }) {
  return successFactorsCustomApiCall.run({
    ...createMockActionContext({
      propsValue: { url: { url }, method: HttpMethod.GET, headers, queryParams: {} },
    }),
    auth: AUTH,
  });
}

function runWith({
  propsValue,
  writeFile = vi.fn(async () => 'https://files.example/output.pdf'),
  auth = AUTH,
}: {
  propsValue: Record<string, unknown>;
  writeFile?: (params: { fileName: string; data: Buffer }) => Promise<string>;
  auth?: typeof AUTH;
}) {
  const context = createMockActionContext({
    propsValue: { url: { url: '/PerPerson' }, method: HttpMethod.GET, headers: {}, queryParams: {}, ...propsValue },
  });
  return successFactorsCustomApiCall.run({
    ...context,
    files: { ...context.files, write: writeFile },
    auth,
  });
}

function mockSend() {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { d: {} } });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Custom API Call request guards', () => {
  it('passes a TLS-verifying dispatcher', async () => {
    const send = mockSend();
    await runCustomApiCall({ url: '/PerPerson' });
    const [, options] = send.mock.calls[0];
    expect(options?.dispatcher).toBeDefined();
    expect(options?.dispatcher).not.toBeNull();
  });

  it('redacts request bodies in errors and does not follow redirects', async () => {
    const send = mockSend();
    await runCustomApiCall({ url: '/PerPerson' });
    const [request] = send.mock.calls[0];
    expect(request.redactBodyInErrors).toBe(true);
    expect(request.followRedirects).toBe(false);
  });

  it('resolves a relative path under /odata/v2', async () => {
    const send = mockSend();
    await runCustomApiCall({ url: "User('admin')" });
    expect(send.mock.calls[0][0].url).toBe("https://api4.successfactors.com/odata/v2/User('admin')");
  });

  it('refuses another host before any request', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest');
    await expect(runCustomApiCall({ url: 'https://attacker.example.com/odata/v2/User' })).rejects.toThrow(
      'Custom API Call URL',
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('sets the bearer header and ignores a user-supplied Authorization header', async () => {
    const send = mockSend();
    await runCustomApiCall({ url: '/PerPerson', headers: { Authorization: 'Bearer other', 'X-Custom': 'yes' } });
    expect(send.mock.calls[0][0].headers).toMatchObject({
      Authorization: 'Bearer token-1',
      'X-Custom': 'yes',
    });
  });
});

describe('Custom API Call request building', () => {
  it('does not offer the Follow redirects prop it cannot honour', () => {
    expect(Object.keys(successFactorsCustomApiCall.props)).not.toContain('followRedirects');
    expect(successFactorsCustomApiCall.props).toHaveProperty('failsafe');
    const grouped = (successFactorsCustomApiCall.propertyGroups ?? []).flatMap((group) => group.props);
    expect(grouped).not.toContain('followRedirects');
  });

  it('sends a JSON object body', async () => {
    const send = mockSend();
    await runWith({ propsValue: { method: HttpMethod.POST, body_type: 'json', body: { data: { userId: 'a' } } } });
    expect(send.mock.calls[0][0].body).toEqual({ userId: 'a' });
  });

  it('sends a JSON array body', async () => {
    const send = mockSend();
    await runWith({ propsValue: { method: HttpMethod.POST, body_type: 'json', body: { data: [1, 2] } } });
    expect(send.mock.calls[0][0].body).toEqual([1, 2]);
  });

  it.each([
    [42, '42'],
    [0, '0'],
    [false, 'false'],
  ])('sends the JSON primitive body %j as JSON with an application/json Content-Type', async (data, wire) => {
    const send = mockSend();
    await runWith({ propsValue: { method: HttpMethod.POST, body_type: 'json', body: { data } } });
    const [request] = send.mock.calls[0];
    expect(request.body).toBe(wire);
    expect(request.headers?.['Content-Type']).toBe('application/json');
  });

  it('sends a JSON text body as given, as an agent or MCP call passes it', async () => {
    const send = mockSend();
    await runWith({ propsValue: { method: HttpMethod.POST, body_type: 'json', body: { data: '{"firstName":"Ann"}' } } });
    const [request] = send.mock.calls[0];
    expect(request.body).toBe('{"firstName":"Ann"}');
    expect(request.headers?.['Content-Type']).toBe('application/json');
  });

  it('keeps object JSON bodies as objects without forcing a Content-Type', async () => {
    const send = mockSend();
    await runWith({ propsValue: { method: HttpMethod.POST, body_type: 'json', body: { data: { a: 1 } } } });
    const [request] = send.mock.calls[0];
    expect(request.body).toEqual({ a: 1 });
    expect(request.headers?.['Content-Type']).toBeUndefined();
  });

  it('sends a raw body', async () => {
    const send = mockSend();
    await runWith({ propsValue: { method: HttpMethod.POST, body_type: 'raw', body: { data: '<xml/>' } } });
    expect(send.mock.calls[0][0].body).toBe('<xml/>');
  });

  it('sends no body for body type none', async () => {
    const send = mockSend();
    await runWith({ propsValue: { method: HttpMethod.POST, body_type: 'none', body: { data: 'x' } } });
    expect(send.mock.calls[0][0].body).toBeUndefined();
  });

  it('builds form data with text and file rows and skips a file row without a file', async () => {
    const send = mockSend();
    await runWith({
      propsValue: {
        method: HttpMethod.POST,
        body_type: 'form_data',
        body: {
          data: [
            { fieldName: 'note', fieldType: 'text', textFieldValue: 'hello' },
            { fieldName: 'doc', fieldType: 'file', fileFieldValue: { filename: 'a.txt', data: Buffer.from('file-bytes') } },
            { fieldName: 'empty', fieldType: 'file', textFieldValue: 'stale text', fileFieldValue: undefined },
          ],
        },
      },
    });
    const body: unknown = send.mock.calls[0][0].body;
    if (!(body instanceof FormData)) {
      throw new Error('expected FormData');
    }
    expect(body.get('note')).toBe('hello');
    const file = body.get('doc');
    if (!(file instanceof Blob)) {
      throw new Error('expected a file part');
    }
    expect(Buffer.from(await file.arrayBuffer()).toString()).toBe('file-bytes');
    expect(body.has('empty')).toBe(false);
  });

  it('accepts a lowercase method', async () => {
    const send = mockSend();
    await runWith({ propsValue: { method: ' post ' } });
    expect(send.mock.calls[0][0].method).toBe(HttpMethod.POST);
  });

  it('names the allowed methods for an unknown method', async () => {
    await expect(runWith({ propsValue: { method: 'fetch' } })).rejects.toThrow('Method must be one of');
  });

  it('maps the timeout prop to milliseconds', async () => {
    const send = mockSend();
    await runWith({ propsValue: { timeout: 15 } });
    expect(send.mock.calls[0][0].timeout).toBe(15_000);
  });

  it('maps a timeout abort to a clear error', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new DOMException('This operation was aborted', 'AbortError'));
    await expect(runWith({ propsValue: { timeout: 15 } })).rejects.toThrow(
      'SAP SuccessFactors did not answer within 15 seconds',
    );
  });

  it('rethrows HTTP errors with the SuccessFactors hint and vendor text', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError('[redacted]', { status: 401, responseBody: { error: { code: 'X', message: { lang: 'en', value: 'Token expired' } } } }),
    );
    const error = await runWith({ propsValue: {} }).catch((e: unknown) => e);
    expect(String(error)).toContain('Reconnect the connection; if it still fails, check its company ID');
    expect(String(error)).toContain('Token expired');
  });

  it('returns the failure as output when Return Error as Output is on', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError('[redacted]', { status: 404, responseBody: { error: 'not found' } }),
    );
    await expect(runWith({ propsValue: { failsafe: true } })).resolves.toEqual({
      response: { status: 404, body: { error: 'not found' } },
      request: { body: '[redacted]' },
    });
  });

  it('returns the piece timeout message as output when Return Error as Output is on', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new DOMException('This operation was aborted', 'AbortError'));
    await expect(runWith({ propsValue: { failsafe: true, timeout: 15 } })).resolves.toEqual({
      response: { status: 0, body: 'SAP SuccessFactors did not answer within 15 seconds. Try again later.' },
      request: { body: '[redacted]' },
    });
  });

  it('tells agents it returns the status and body, without promising response headers', () => {
    const description = successFactorsCustomApiCall.aiMetadata?.description ?? '';
    expect(description).toContain('Returns the status code and the response body.');
    expect(description).not.toMatch(/headers/i);
  });

  it('declares the failsafe output shape in the output schema', () => {
    const keys = (successFactorsCustomApiCall.outputSchema?.fields ?? []).map((field) => ({
      key: field.key,
      children: (field.children ?? []).map((child) => child.key),
    }));
    expect(keys).toEqual(
      expect.arrayContaining([
        { key: 'response', children: ['status', 'body'] },
        { key: 'request', children: ['body'] },
      ]),
    );
    expect(JSON.stringify(successFactorsCustomApiCall.outputSchema)).not.toContain('headers');
  });

  it('writes a binary response to a file', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
      status: 200,
      headers: { 'content-type': 'application/pdf; charset=binary' },
      body: Buffer.from('%PDF'),
    });
    const writeFile = vi.fn(async () => 'https://files.example/output.pdf');
    const result = await runWith({ propsValue: { response_is_binary: true }, writeFile });
    expect(writeFile).toHaveBeenCalledWith({ fileName: 'output.pdf', data: Buffer.from('%PDF') });
    expect(result).toMatchObject({ status: 200, body: 'https://files.example/output.pdf' });
  });

  it('does not double the /odata/v2 prefix of a relative path', async () => {
    const send = mockSend();
    await runCustomApiCall({ url: "/odata/v2/User('admin')" });
    expect(send.mock.calls[0][0].url).toBe("https://api4.successfactors.com/odata/v2/User('admin')");
  });

  it('strips only the lowercase /odata/v2 prefix, like the absolute URL check', async () => {
    const send = mockSend();
    await runCustomApiCall({ url: '/OData/v2/User' });
    expect(send.mock.calls[0][0].url).toBe('https://api4.successfactors.com/odata/v2/OData/v2/User');
    await expect(runCustomApiCall({ url: 'https://api4.successfactors.com/OData/v2/User' })).rejects.toThrow(
      'Custom API Call URL must start with',
    );
  });

  it('refuses a relative path that hides .. behind a tab', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest');
    await expect(runCustomApiCall({ url: '/.\t./.\t./oauth/validate' })).rejects.toThrow('Custom API Call URL');
    expect(send).not.toHaveBeenCalled();
  });

  it('tells the user to reconnect when the connection has no access token', async () => {
    const send = vi.spyOn(httpClient, 'sendRequest');
    await expect(runWith({ propsValue: {}, auth: { ...AUTH, access_token: '' } })).rejects.toThrow(
      'Reconnect the SAP SuccessFactors connection',
    );
    expect(send).not.toHaveBeenCalled();
  });
});
