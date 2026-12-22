import { httpClient, HttpMethod } from '@activepieces/pieces-common';

const BASE_URL = 'https://api.so-me.studio';

async function runTool({
  apiKey,
  tool,
  values,
  nullable,
  list,
}: {
  apiKey: string;
  tool: string;
  values: Record<string, unknown>;
  nullable: string[];
  list: string | undefined;
}): Promise<unknown> {
  const response = await httpClient.sendRequest<unknown>({
    method: HttpMethod.POST,
    url: `${BASE_URL}/mcp/posting`,
    headers: {
      'X-API-Key': apiKey,
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      'User-Agent': 'activepieces-social-media-studio',
    },
    body: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: tool, arguments: toolArguments({ values, nullable }) },
    },
  });
  const answer = readAnswer(response.body);
  if (answer.error !== undefined) {
    throw new Error(answer.error);
  }
  if (list === undefined) {
    return answer.value;
  }
  const items = isRecord(answer.value) ? answer.value[list] : undefined;
  return Array.isArray(items) ? items : [];
}

async function listAccounts({
  apiKey,
}: {
  apiKey: string;
}): Promise<AccountOption[]> {
  const value = await runTool({
    apiKey,
    tool: 'list_accounts',
    values: {},
    nullable: [],
    list: 'accounts',
  });
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(isRecord).map((account) => ({
    value: String(account['id'] ?? ''),
    label: `${String(account['platform'] ?? '')} — ${String(account['accountName'] ?? account['userName'] ?? account['id'] ?? '')}`,
  }));
}

function toolArguments({
  values,
  nullable,
}: {
  values: Record<string, unknown>;
  nullable: string[];
}): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values)
      .map(([name, value]): [string, unknown] => {
        if (
          nullable.includes(name) &&
          typeof value === 'string' &&
          /^(none|null)$/i.test(value.trim())
        ) {
          return [name, null];
        }
        return [name, typeof value === 'string' ? value.trim() : value];
      })
      .filter(([, value]) => value === null || !isEmpty(value)),
  );
}

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === '') {
    return true;
  }
  return Array.isArray(value) && value.length === 0;
}

function readAnswer(body: unknown): ToolAnswer {
  const message = typeof body === 'string' ? messageFromText(body) : body;
  if (!isRecord(message)) {
    return { error: 'Social media studio sent no answer.' };
  }
  const rpcError = message['error'];
  if (isRecord(rpcError)) {
    return { error: String(rpcError['message'] ?? 'The request failed.') };
  }
  const result = isRecord(message['result']) ? message['result'] : {};
  const content = Array.isArray(result['content'])
    ? result['content'].filter(isRecord)
    : [];
  const text = content.find((part) => part['type'] === 'text');
  const textValue =
    typeof text?.['text'] === 'string' ? text['text'] : undefined;
  if (result['isError'] === true) {
    return { error: textValue ?? 'The request failed.' };
  }
  if (result['structuredContent'] !== undefined) {
    return { value: result['structuredContent'] };
  }
  if (textValue === undefined) {
    return { value: {} };
  }
  try {
    return { value: JSON.parse(textValue) };
  } catch {
    return { value: { message: textValue } };
  }
}

function messageFromText(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  const messages = text
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => {
      try {
        return JSON.parse(line.slice(5).trim());
      } catch {
        return undefined;
      }
    })
    .filter(
      (parsed) =>
        isRecord(parsed) &&
        (parsed['result'] !== undefined || parsed['error'] !== undefined),
    );
  return messages[messages.length - 1];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const socialMediaStudioClient = {
  baseUrl: BASE_URL,
  runTool,
  listAccounts,
  readAnswer,
  toolArguments,
};

type ToolAnswer =
  { value: unknown; error?: undefined } | { error: string; value?: undefined };
type AccountOption = { label: string; value: string };
