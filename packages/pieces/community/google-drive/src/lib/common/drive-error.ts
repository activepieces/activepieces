function fieldOf({ source, key }: { source: unknown; key: string }): unknown {
  return typeof source === 'object' && source !== null
    ? Reflect.get(source, key)
    : undefined;
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function detailOfBody(body: unknown): DriveErrorDetail {
  const error = fieldOf({ source: body, key: 'error' });
  const errors = fieldOf({ source: error, key: 'errors' });
  const first: unknown = Array.isArray(errors) ? errors[0] : undefined;
  return {
    reason: textOf(fieldOf({ source: first, key: 'reason' })),
    message:
      textOf(fieldOf({ source: first, key: 'message' })) ??
      textOf(fieldOf({ source: error, key: 'message' })),
  };
}

function detailOf(error: unknown): DriveErrorDetail {
  const response = fieldOf({ source: error, key: 'response' });
  return detailOfBody(fieldOf({ source: response, key: 'data' }));
}

function statusOf(error: unknown): number | undefined {
  const response = fieldOf({ source: error, key: 'response' });
  const status = fieldOf({ source: response, key: 'status' });
  return typeof status === 'number' ? status : undefined;
}

function isPassing(error: unknown): boolean {
  const status = statusOf(error);
  if (status === undefined || status === 429 || status >= 500) {
    return true;
  }
  return status === 403 && USAGE_LIMITS.includes(detailOf(error).reason ?? '');
}

function isNoAccess(error: unknown): boolean {
  const status = statusOf(error);
  return status === 404 || (status === 403 && !isPassing(error));
}

async function messageOfResponse(response: Response): Promise<string | undefined> {
  try {
    return detailOfBody(await response.json()).message;
  } catch {
    return undefined;
  }
}

const USAGE_LIMITS = [
  'rateLimitExceeded',
  'userRateLimitExceeded',
  'dailyLimitExceeded',
];

export const driveError = {
  statusOf,
  isPassing,
  isNoAccess,
  detailOf,
  messageOfResponse,
};

type DriveErrorDetail = {
  reason: string | undefined;
  message: string | undefined;
};
