import { AuthenticationType, HttpMethod } from '@activepieces/pieces-common';
import { AppConnectionType, createMockActionContext } from '@activepieces/pieces-framework';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { onedriveGetCopyStatus } from '../src/lib/actions/onedrive-get-copy-status';
import { oneDriveApi } from '../src/lib/common/graph-api';
import { getGraphBaseUrl, microsoftCloudProperty } from '../src/lib/common/microsoft-cloud';

const { sendRequest } = vi.hoisted(() => ({
  sendRequest: vi.fn(),
}));

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  return {
    ...actual,
    httpClient: { sendRequest },
  };
});

const DOD_CLOUD = 'login.microsoftonline.us:443';

type CopyStatusContext = Parameters<typeof onedriveGetCopyStatus.run>[0];

describe('cloud options', () => {
  test('keeps the existing stored values and adds a distinct DoD value', () => {
    const options = microsoftCloudProperty.options.options;
    expect(options.map((option) => [option.label, option.value])).toEqual([
      ['Commercial (Global)', 'login.microsoftonline.com'],
      ['US Government (GCC High)', 'login.microsoftonline.us'],
      ['US Government (DoD)', DOD_CLOUD],
    ]);
  });

  test('maps each cloud to its Graph root', () => {
    expect(getGraphBaseUrl('login.microsoftonline.com')).toBe('https://graph.microsoft.com');
    expect(getGraphBaseUrl('login.microsoftonline.us')).toBe('https://graph.microsoft.us');
    expect(getGraphBaseUrl(DOD_CLOUD)).toBe('https://dod-graph.microsoft.us');
    expect(getGraphBaseUrl(undefined)).toBe('https://graph.microsoft.com');
  });
});

describe('DoD requests', () => {
  beforeEach(() => {
    sendRequest.mockReset();
    sendRequest.mockResolvedValue({ status: 200, headers: {}, body: { id: 'root-id' } });
  });

  test('sends Graph calls to dod-graph with the bearer token', async () => {
    const auth = { access_token: 'test-token', props: { cloud: DOD_CLOUD }, data: {} };
    await oneDriveApi.request({ auth, method: HttpMethod.GET, path: '/me/drive/root' });
    expect(sendRequest).toHaveBeenCalledTimes(1);
    const request = sendRequest.mock.calls[0][0];
    expect(request.url).toBe('https://dod-graph.microsoft.us/v1.0/me/drive/root');
    expect(request.authentication).toEqual({ type: AuthenticationType.BEARER_TOKEN, token: 'test-token' });
  });

  test('accepts a page link on dod-graph and rejects one on the GCC High host', async () => {
    const auth = { access_token: 'test-token', props: { cloud: DOD_CLOUD }, data: {} };
    const link = 'https://dod-graph.microsoft.us/v1.0/me/drive/root/children?$skiptoken=abc';
    await oneDriveApi.request({ auth, method: HttpMethod.GET, path: link });
    expect(sendRequest.mock.calls[0][0].url).toBe(link);
    await expect(
      oneDriveApi.request({
        auth,
        method: HttpMethod.GET,
        path: 'https://graph.microsoft.us/v1.0/me/drive/root/children?$skiptoken=abc',
      }),
    ).rejects.toThrow(/not a Microsoft Graph URL for this connection/);
  });

  test.each([
    'https://contoso-my.sharepoint-mil.us/_api/v2.0/monitor/abc',
    'https://contoso.dps.mil/_api/v2.0/monitor/abc',
  ])('Get Copy Status accepts a monitor URL on the DoD SharePoint host %s', async (monitorUrl) => {
    sendRequest.mockResolvedValue({ status: 200, headers: {}, body: { status: 'inProgress', percentageComplete: 40 } });
    const context: CopyStatusContext = {
      ...createMockActionContext<typeof onedriveGetCopyStatus.props>({ propsValue: { monitorUrl } }),
      auth: {
        type: AppConnectionType.OAUTH2,
        client_id: 'client-id',
        client_secret: 'client-secret',
        redirect_url: 'https://example.invalid/redirect',
        token_type: 'Bearer',
        access_token: 'test-token',
        refresh_token: 'refresh-token',
        claimed_at: 0,
        scope: '',
        token_url: `https://${DOD_CLOUD}/common/oauth2/v2.0/token`,
        data: {},
        props: { cloud: DOD_CLOUD },
      },
    };
    const result = await onedriveGetCopyStatus.run(context);
    expect(sendRequest.mock.calls[0][0].url).toBe(monitorUrl);
    expect(result).toMatchObject({ status: 'inProgress', percentageComplete: 40 });
  });
});
