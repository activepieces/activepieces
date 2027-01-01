import {
  HttpError,
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { tryCatch } from '@activepieces/pieces-framework';

const BASE_URL = 'https://api.iranpayamak.com';
const DEFAULT_NUMBER_FORMAT = 'english';

function buildHeaders({ apiKey }: { apiKey: string }): Record<string, string> {
  return {
    'Api-Key': apiKey,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

function readStringField({
  value,
  key,
}: {
  value: unknown;
  key: string;
}): string | undefined {
  if (typeof value !== 'object' || value === null || !(key in value)) {
    return undefined;
  }
  const field = Reflect.get(value, key);
  return typeof field === 'string' ? field : undefined;
}

function readNumberField({
  value,
  key,
}: {
  value: unknown;
  key: string;
}): number | undefined {
  if (typeof value !== 'object' || value === null || !(key in value)) {
    return undefined;
  }
  const field = Reflect.get(value, key);
  return typeof field === 'number' ? field : undefined;
}

function readUnknownField({
  value,
  key,
}: {
  value: unknown;
  key: string;
}): unknown {
  if (typeof value !== 'object' || value === null || !(key in value)) {
    return undefined;
  }
  return Reflect.get(value, key);
}

function stringifyMessage(message: unknown): string | undefined {
  if (typeof message === 'string' && message.trim() !== '') {
    return message.trim();
  }
  if (Array.isArray(message)) {
    const parts = message
      .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
      .map((item) => item.trim());
    return parts.length > 0 ? parts.join(', ') : undefined;
  }
  if (typeof message === 'object' && message !== null) {
    const parts: string[] = [];
    for (const value of Object.values(message)) {
      const nested = stringifyMessage(value);
      if (nested) {
        parts.push(nested);
      }
    }
    return parts.length > 0 ? parts.join(', ') : undefined;
  }
  return undefined;
}

function extractApiMessage(body: unknown): string | undefined {
  return (
    stringifyMessage(readUnknownField({ value: body, key: 'message' })) ??
    stringifyMessage(readUnknownField({ value: body, key: 'messages' }))
  );
}

function formatRequestError(error: unknown): string {
  if (error instanceof HttpError) {
    const apiMessage = extractApiMessage(error.response.body);
    if (apiMessage) {
      return apiMessage;
    }
    return `Faraz SMS request failed with status ${error.response.status}`;
  }
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  return 'Faraz SMS request failed';
}

function assertSuccessStatus(body: unknown): void {
  const status = readStringField({ value: body, key: 'status' });
  if (status === 'error') {
    throw new Error(extractApiMessage(body) ?? 'Faraz SMS returned an error');
  }
}

async function request<T>({
  apiKey,
  method,
  path,
  body,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  body?: unknown;
}): Promise<T> {
  const { data: response, error } = await tryCatch(() =>
    httpClient.sendRequest<T>({
      method,
      url: `${BASE_URL}${path}`,
      headers: buildHeaders({ apiKey }),
      body,
    }),
  );
  if (error) {
    throw new Error(formatRequestError(error));
  }
  assertSuccessStatus(response.body);
  return response.body;
}

function resolveLineNumber({
  lineNumber,
  defaultLineNumber,
}: {
  lineNumber?: string;
  defaultLineNumber?: string;
}): string {
  const fromAction = lineNumber?.trim() ?? '';
  if (fromAction !== '') {
    return fromAction;
  }
  const fromConnection = defaultLineNumber?.trim() ?? '';
  if (fromConnection !== '') {
    return fromConnection;
  }
  throw new Error(
    'A sender line number is required. Set it on the action or as the default line on the Faraz SMS connection.',
  );
}

function resolveNumberFormat(numberFormat?: string): string {
  const trimmed = numberFormat?.trim() ?? '';
  return trimmed === '' ? DEFAULT_NUMBER_FORMAT : trimmed;
}

function normalizeRecipients(recipients: unknown): string[] {
  if (!Array.isArray(recipients) || recipients.length === 0) {
    throw new Error('At least one recipient phone number is required.');
  }
  const numbers = recipients
    .map((item) => {
      if (typeof item === 'string') {
        return item.trim();
      }
      const phone = readStringField({ value: item, key: 'phone' });
      return phone?.trim() ?? '';
    })
    .filter((item) => item !== '');
  if (numbers.length === 0) {
    throw new Error('At least one recipient phone number is required.');
  }
  return numbers;
}

function normalizeAttributes(attributes: unknown): Record<string, string> {
  if (attributes === undefined || attributes === null) {
    return {};
  }
  if (typeof attributes !== 'object' || Array.isArray(attributes)) {
    throw new Error('Pattern attributes must be a set of key-value pairs.');
  }
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined || value === null) {
      continue;
    }
    normalized[key] = String(value);
  }
  return normalized;
}

function flattenSendResult(body: unknown): FarazsmsSendResult {
  const data = readUnknownField({ value: body, key: 'data' });
  const requestId =
    typeof data === 'number'
      ? data
      : (readNumberField({ value: data, key: 'id' }) ?? null);
  const scheduleValue = readUnknownField({ value: data, key: 'schedule' });
  return {
    status: readStringField({ value: body, key: 'status' }) ?? null,
    message:
      readStringField({ value: body, key: 'message' }) ??
      stringifyMessage(readUnknownField({ value: body, key: 'messages' })) ??
      null,
    request_id: requestId,
    request_type: readStringField({ value: data, key: 'type' }) ?? null,
    request_status: readStringField({ value: data, key: 'status' }) ?? null,
    schedule: typeof scheduleValue === 'string' ? scheduleValue : null,
  };
}

function flattenBalanceResult(body: unknown): FarazsmsBalanceResult {
  const data = readUnknownField({ value: body, key: 'data' });
  const details = readUnknownField({ value: data, key: 'details' });
  const balanceAmount = readUnknownField({ value: data, key: 'balanceAmount' });
  const balanceCount = readUnknownField({ value: data, key: 'balanceCount' });
  return {
    status: readStringField({ value: body, key: 'status' }) ?? null,
    message: readStringField({ value: body, key: 'message' }) ?? null,
    balance_amount: typeof balanceAmount === 'number' ? balanceAmount : null,
    balance_count: typeof balanceCount === 'number' ? balanceCount : null,
    details: Array.isArray(details) ? JSON.stringify(details) : null,
  };
}

async function sendSimpleSms({
  apiKey,
  text,
  recipients,
  lineNumber,
  defaultLineNumber,
  numberFormat,
}: {
  apiKey: string;
  text: string;
  recipients: unknown;
  lineNumber?: string;
  defaultLineNumber?: string;
  numberFormat?: string;
}): Promise<FarazsmsSendResult> {
  const body = await request<unknown>({
    apiKey,
    method: HttpMethod.POST,
    path: '/ws/v1/sms/simple',
    body: {
      text,
      recipients: normalizeRecipients(recipients),
      line_number: resolveLineNumber({ lineNumber, defaultLineNumber }),
      number_format: resolveNumberFormat(numberFormat),
    },
  });
  return flattenSendResult(body);
}

async function sendPatternSms({
  apiKey,
  code,
  recipient,
  attributes,
  lineNumber,
  defaultLineNumber,
  numberFormat,
}: {
  apiKey: string;
  code: string;
  recipient: string;
  attributes: unknown;
  lineNumber?: string;
  defaultLineNumber?: string;
  numberFormat?: string;
}): Promise<FarazsmsSendResult> {
  const body = await request<unknown>({
    apiKey,
    method: HttpMethod.POST,
    path: '/ws/v1/sms/pattern',
    body: {
      code,
      recipient: recipient.trim(),
      attributes: normalizeAttributes(attributes),
      line_number: resolveLineNumber({ lineNumber, defaultLineNumber }),
      number_format: resolveNumberFormat(numberFormat),
    },
  });
  return flattenSendResult(body);
}

async function getBalance({
  apiKey,
}: {
  apiKey: string;
}): Promise<FarazsmsBalanceResult> {
  const body = await request<unknown>({
    apiKey,
    method: HttpMethod.GET,
    path: '/ws/v1/account/balance',
  });
  return flattenBalanceResult(body);
}

async function validateApiKey({
  apiKey,
}: {
  apiKey: string;
}): Promise<{ valid: true } | { valid: false; error: string }> {
  const trimmed = apiKey.trim();
  if (trimmed === '') {
    return { valid: false, error: 'API key is required.' };
  }
  const { error } = await tryCatch(() => getBalance({ apiKey: trimmed }));
  if (error) {
    return {
      valid: false,
      error:
        error instanceof Error
          ? error.message
          : 'Could not validate the Faraz SMS API key.',
    };
  }
  return { valid: true };
}

export const farazsmsClient = {
  baseUrl: BASE_URL,
  buildHeaders,
  resolveLineNumber,
  resolveNumberFormat,
  normalizeRecipients,
  normalizeAttributes,
  sendSimpleSms,
  sendPatternSms,
  getBalance,
  validateApiKey,
};

type FarazsmsSendResult = {
  status: string | null;
  message: string | null;
  request_id: number | null;
  request_type: string | null;
  request_status: string | null;
  schedule: string | null;
};

type FarazsmsBalanceResult = {
  status: string | null;
  message: string | null;
  balance_amount: number | null;
  balance_count: number | null;
  details: string | null;
};
