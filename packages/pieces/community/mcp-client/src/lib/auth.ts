import {
  McpAuthType,
  McpProtocol,
  OAuth2GrantType,
  PieceAuth,
  Property,
} from '@activepieces/pieces-framework';

function serverConnectionProps() {
  return {
    serverUrl: Property.ShortText({
      displayName: 'Server URL',
      description: 'Address of the MCP server you want to call.',
      placeholder: 'https://example.com/mcp',
      required: true,
    }),
    protocol: Property.StaticDropdown({
      displayName: 'Transport',
      description: 'How the step talks to the server.',
      required: true,
      defaultValue: McpProtocol.STREAMABLE_HTTP,
      display: 'cards',
      options: {
        options: [
          {
            label: 'Streamable HTTP',
            value: McpProtocol.STREAMABLE_HTTP,
            description: 'Recommended',
          },
          {
            label: 'HTTP',
            value: McpProtocol.SIMPLE_HTTP,
            description: 'JSON only',
          },
          {
            label: 'SSE',
            value: McpProtocol.SSE,
            description: 'Deprecated',
          },
        ],
      },
    }),
  };
}

export const mcpClientAuth = PieceAuth.CustomAuth({
  displayName: 'API Key / Headers',
  description:
    'Connect to an external MCP server. Fill only the fields relevant to the chosen authentication method.',
  required: true,
  props: {
    ...serverConnectionProps(),
    authType: Property.StaticDropdown({
      displayName: 'Authentication',
      description: 'How the server checks who you are.',
      required: true,
      defaultValue: McpAuthType.NONE,
      display: 'cards',
      options: {
        options: [
          {
            label: 'None',
            value: McpAuthType.NONE,
            description: 'No credentials',
          },
          {
            label: 'Bearer Token',
            value: McpAuthType.ACCESS_TOKEN,
            description: 'Auth header',
          },
          {
            label: 'API Key',
            value: McpAuthType.API_KEY,
            description: 'Named header',
          },
          {
            label: 'Custom Headers',
            value: McpAuthType.HEADERS,
            description: 'JSON headers',
          },
        ],
      },
    }),
    accessToken: PieceAuth.SecretText({
      displayName: 'Bearer Token',
      description: 'Used when Authentication is "Bearer Token".',
      required: false,
    }),
    apiKey: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'Used when Authentication is "API Key".',
      required: false,
    }),
    apiKeyHeader: Property.ShortText({
      displayName: 'API Key Header Name',
      description:
        'Header name for the key. Required when Authentication is "API Key".',
      placeholder: 'x-api-key',
      required: false,
    }),
    headers: PieceAuth.SecretText({
      displayName: 'Custom Headers',
      description: 'As a JSON object. Used when Authentication is "Custom Headers".',
      placeholder: '{"x-tenant": "acme"}',
      required: false,
    }),
  },
});

export const mcpOAuth2Auth = PieceAuth.OAuth2({
  displayName: 'OAuth2',
  description: `Connect to an external MCP server that authenticates via OAuth2.

Enter the server URL and click Connect — the OAuth2 endpoints are read from the server's own metadata and a client is registered automatically.

If the server doesn't publish that metadata, or doesn't support Dynamic Client Registration, the fields to fill in by hand appear instead.`,
  authUrl: '{authUrl}',
  tokenUrl: '{tokenUrl}',
  required: true,
  scope: '{scopes}'.split(' '),
  grantType: OAuth2GrantType.AUTHORIZATION_CODE,
  pkce: true,
  pkceMethod: 'S256',
  discovery: {
    serverUrlProp: 'serverUrl',
    authUrlProp: 'authUrl',
    tokenUrlProp: 'tokenUrl',
    scopesProp: 'scopes',
  },
  props: {
    ...serverConnectionProps(),
    authUrl: Property.ShortText({
      displayName: 'Authorize URL',
      required: true,
      description: "The server's authorization endpoint.",
      placeholder: 'https://example.com/oauth/authorize',
    }),
    tokenUrl: Property.ShortText({
      displayName: 'Token URL',
      required: true,
      description: "The server's token endpoint.",
      placeholder: 'https://example.com/oauth/token',
    }),
    scopes: Property.ShortText({
      displayName: 'Scopes',
      required: false,
      description: 'Scopes the server requires, separated by spaces.',
      placeholder: 'read write',
    }),
  },
});

export const mcpAuth = [mcpClientAuth, mcpOAuth2Auth];
