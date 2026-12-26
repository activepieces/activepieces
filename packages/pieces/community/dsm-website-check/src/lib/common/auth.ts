import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const DEFAULT_DSM_API_ENDPOINT =
  'https://www.deutsche-stadtmarketing.de/api/v1/check.php';

export interface DsmAuthProps {
  apiKey?: string;
  apiBaseUrl?: string;
}

export function resolveDsmEndpoint(props?: DsmAuthProps): string {
  const raw = (props?.apiBaseUrl || '').trim();
  if (!raw) return DEFAULT_DSM_API_ENDPOINT;
  if (/\.php(\?|$)/i.test(raw)) return raw;
  return `${raw.replace(/\/+$/, '')}/check.php`;
}

export const dsmWebsiteCheckAuth = PieceAuth.CustomAuth({
  displayName: 'Deutsche Stadtmarketing Audit API',
  description:
    'Optional API key for higher volume limits. Leave API Key empty to use the free public mode (10 checks/hour). Full interactive report: https://www.deutsche-stadtmarketing.de/digitalcheck/',
  required: false,
  props: {
    apiKey: Property.ShortText({
      displayName: 'API Key (Optional)',
      description:
        'Optional Bearer API key from Deutsche Stadtmarketing. Leave empty for free public mode.',
      required: false,
    }),
    apiBaseUrl: Property.ShortText({
      displayName: 'API Endpoint Override (Optional)',
      description: `Defaults to ${DEFAULT_DSM_API_ENDPOINT}`,
      required: false,
    }),
  },
  validate: async ({ auth }) => {
    try {
      const endpoint = resolveDsmEndpoint(auth);
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (auth?.apiKey && auth.apiKey.trim()) {
        headers['Authorization'] = `Bearer ${auth.apiKey.trim()}`;
      }
      const response = await httpClient.sendRequest<{
        ok?: boolean;
        status?: string;
      }>({
        method: HttpMethod.GET,
        url: endpoint,
        queryParams: { health: '1' },
        headers,
      });
      if (response.status === 200 && response.body?.ok) {
        return { valid: true };
      }
      return {
        valid: false,
        error: `Unexpected healthcheck status (HTTP ${response.status}).`,
      };
    } catch (err) {
      return {
        valid: false,
        error:
          err instanceof Error
            ? `Failed to connect to Deutsche Stadtmarketing API: ${err.message}`
            : 'Failed to connect to Deutsche Stadtmarketing API.',
      };
    }
  },
});
