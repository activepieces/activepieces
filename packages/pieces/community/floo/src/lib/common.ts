import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const flooCommon = {
  baseUrl: 'https://api.getfloo.com',
  mcpUrl: 'https://api.getfloo.com/mcp',
};

export function buildToolArguments(
  entries: Record<string, string | number | boolean | undefined>
): Record<string, string | number | boolean> {
  const args: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== '') {
      args[key] = value;
    }
  }
  return args;
}

export async function callFlooTool({
  apiKey,
  toolName,
  toolArguments,
}: CallFlooToolParams) {
  const response = await httpClient.sendRequest({
    method: HttpMethod.POST,
    url: flooCommon.mcpUrl,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: toolName,
        arguments: toolArguments,
      },
    },
  });

  return response.body;
}

export type CallFlooToolParams = {
  apiKey: string;
  toolName: string;
  toolArguments: Record<string, string | number | boolean>;
};
