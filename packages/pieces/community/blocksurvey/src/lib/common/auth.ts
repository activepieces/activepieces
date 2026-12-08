import { OAuth2AuthorizationMethod, PieceAuth } from '@activepieces/pieces-framework';

// BlockSurvey is the OAuth provider (blocksurvey-api-function /activepieces/*).
// Cloud returns to https://cloud.activepieces.com/redirect; a self-hosted instance returns to
// <instance>/redirect. BlockSurvey requires PKCE with S256 for this provider (plain is refused).
export const blockSurveyAuth = PieceAuth.OAuth2({
  description: 'Sign in to BlockSurvey and allow Activepieces to access your workspaces.',
  authUrl: 'https://blocksurvey.io/activepieces/authorize',
  tokenUrl: 'https://webservice.blocksurvey.io/activepieces/oauth/token',
  required: true,
  scope: [],
  pkce: true,
  pkceMethod: 'S256',
  authorizationMethod: OAuth2AuthorizationMethod.BODY,
});
