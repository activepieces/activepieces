import { PieceAuth } from '@activepieces/pieces-framework';

export const flooAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  required: true,
  description: `To get your API key:
1. Sign in to [Floo settings](https://app.getfloo.com/settings).
2. Open **API keys** and create a key. This is the \`FLOO_KEY\` value used to authenticate with the Floo MCP server.`,
});
