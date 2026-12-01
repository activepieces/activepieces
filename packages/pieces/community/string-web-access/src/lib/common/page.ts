import { HttpMethod, HttpResponse } from '@activepieces/pieces-common';
import { stringWebAccessClient } from './client';

async function fetchPage({
  apiKey,
  body,
  format,
  operation,
}: {
  apiKey: string;
  body: Record<string, unknown>;
  format: PageFormat;
  operation: string;
}): Promise<PageResult> {
  const response = await stringWebAccessClient.request<unknown>({
    apiKey,
    method: HttpMethod.POST,
    path: '/fetch',
    body: { ...body, format: format === 'markdown' ? 'markdown' : 'json' },
    operation,
  });
  return format === 'markdown' ? fromMarkdown({ response }) : fromEnvelope({ response });
}

function fromMarkdown({ response }: { response: HttpResponse<unknown> }): PageResult {
  const statusCode = stringWebAccessClient.readHeader({ headers: response.headers, name: 'x-status-code' });
  return {
    status_code: statusCode === null ? null : Number(statusCode),
    final_url: stringWebAccessClient.readHeader({ headers: response.headers, name: 'x-final-url' }),
    content: typeof response.body === 'string' ? response.body : JSON.stringify(response.body),
  };
}

function fromEnvelope({ response }: { response: HttpResponse<unknown> }): PageResult {
  const envelope = stringWebAccessClient.isRecord(response.body) ? response.body : {};
  return {
    status_code: stringWebAccessClient.readNumber({ record: envelope, key: 'statusCode' }),
    final_url:
      stringWebAccessClient.readString({ record: envelope, key: 'finalUrl' }) ??
      stringWebAccessClient.readHeader({ headers: response.headers, name: 'x-final-url' }),
    content: envelope['data'] ?? null,
  };
}

function headersToSend({ headers }: { headers: Record<string, unknown> | undefined }): Record<string, unknown> | null {
  if (headers === undefined || Object.keys(headers).length === 0) {
    return null;
  }
  return headers;
}

export const stringWebAccessPage = { fetchPage, headersToSend };

export type PageFormat = 'markdown' | 'original';

export type PageResult = {
  status_code: number | null;
  final_url: string | null;
  content: unknown;
};
