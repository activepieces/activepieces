function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function responseOf(error: unknown): Record<string, unknown> | undefined {
  if (!isRecord(error) || !('response' in error)) {
    return undefined;
  }
  const response = error['response'];
  return isRecord(response) ? response : undefined;
}

function status(error: unknown): number | undefined {
  if (!isRecord(error)) {
    return undefined;
  }
  const response = responseOf(error);
  const candidate = response && 'status' in response ? response['status'] : error['code'];
  return typeof candidate === 'number' && Number.isInteger(candidate) && candidate >= 100 && candidate <= 599 ? candidate : undefined;
}

function networkCode(error: unknown): string | undefined {
  if (!isRecord(error)) {
    return undefined;
  }
  const code = error['code'];
  return typeof code === 'string' && code.trim() !== '' && !/^\d+$/.test(code) ? code : undefined;
}

function parsePayload(payload: unknown): unknown {
  if (typeof payload !== 'string') {
    return payload;
  }
  try {
    return JSON.parse(payload);
  } catch {
    return payload;
  }
}

function detail(error: unknown): { reason?: string; message?: string } {
  const response = responseOf(error);
  const payload = parsePayload(response?.['data'] ?? response?.['body']);
  if (typeof payload === 'string') {
    const text = payload.trim();
    if (text === '' || text.startsWith('<')) {
      return statusText(response);
    }
    return { message: text.slice(0, MAX_TEXT_LENGTH) };
  }
  if (!isRecord(payload)) {
    return {};
  }
  const googleError = payload['error'];
  if (typeof googleError === 'string') {
    const description = payload['error_description'];
    return {
      reason: googleError,
      message: typeof description === 'string' ? description : undefined,
    };
  }
  if (!isRecord(googleError)) {
    return {};
  }
  const errors = googleError['errors'];
  const first = Array.isArray(errors) && errors.length > 0 ? errors[0] : undefined;
  const reason = isRecord(first) && typeof first['reason'] === 'string' ? first['reason'] : undefined;
  const message = typeof googleError['message'] === 'string' ? googleError['message'] : undefined;
  return { reason, message };
}

function statusText(response: Record<string, unknown> | undefined): { message?: string } {
  const text = response?.['statusText'];
  return typeof text === 'string' && text.trim() !== '' ? { message: text.trim() } : {};
}

function describe(error: unknown): string {
  const { reason, message } = detail(error);
  if (reason && message) {
    return `${reason}: ${message}`;
  }
  if (reason || message) {
    return reason ?? message ?? '';
  }
  const httpStatus = status(error);
  if (responseOf(error) && httpStatus !== undefined) {
    return `HTTP ${httpStatus}`;
  }
  const code = networkCode(error);
  if (code) {
    return `network error ${code}${error instanceof Error && error.message ? `: ${error.message}` : ''}`;
  }
  return error instanceof Error ? error.message : String(error);
}

function googleSaid(error: unknown): string {
  return `(Google said: ${describe(error)})`;
}

const MAX_TEXT_LENGTH = 300;

export const googleApiError = { status, detail, describe, googleSaid };
