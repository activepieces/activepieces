import { AuthenticationType, httpClient, HttpMethod } from '@activepieces/pieces-common';

async function callTool({ apiKey, tool, body }: CallToolParams): Promise<StalkchainToolResult> {
  const response = await httpClient.sendRequest<StalkchainToolResult>({
    method: HttpMethod.POST,
    url: `${STALKCHAIN_BASE_URL}/api/v1/tools/${tool}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: apiKey,
    },
    body,
  });
  return response.body;
}

async function getAccount({ apiKey }: { apiKey: string }): Promise<unknown> {
  const response = await httpClient.sendRequest({
    method: HttpMethod.GET,
    url: `${STALKCHAIN_BASE_URL}/api/v1/me`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: apiKey,
    },
  });
  return response.body;
}

export const STALKCHAIN_BASE_URL = 'https://data.stalkchain.com';

export const stalkchainApi = { callTool, getAccount };

type CallToolParams = {
  apiKey: string;
  tool: string;
  body: Record<string, unknown>;
};

export type StalkchainToolResult = {
  data?: unknown;
  notes?: string[];
  credits: { charged?: number; remaining: number };
  meta: { tool: string; generatedAt: string; durationMs: number };
};
