import { OAuth2GrantType, PieceAuth } from '@activepieces/pieces-framework';
import { callRailwatchMcpTool, getRailwatchBaseUrl } from './client';

export const railwatchAuth = PieceAuth.OAuth2({
  displayName: 'RailWatch OAuth 2.0',
  description:
    'Connect your RailWatch account using OAuth 2.1 (PKCE S256) to watch Wellfound startup job searches and receive structured job change alerts.',
  authUrl: `${getRailwatchBaseUrl()}/oauth/authorize`,
  tokenUrl: `${getRailwatchBaseUrl()}/oauth/token`,
  grantType: OAuth2GrantType.AUTHORIZATION_CODE,
  pkce: true,
  pkceMethod: 'S256',
  scope: ['monitors:read', 'monitors:write'],
  required: true,
  validate: async ({ auth }) => {
    const accessToken = auth?.access_token;
    if (!accessToken) {
      return {
        valid: false,
        error: 'Missing RailWatch OAuth access token.',
      };
    }
    try {
      await callRailwatchMcpTool(accessToken, 'list_my_monitors', {});
      return { valid: true };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to verify RailWatch credentials.';
      return {
        valid: false,
        error: message,
      };
    }
  },
});
