import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { telegramCommons } from '.';

export async function validateBotToken({
  botToken,
}: {
  botToken: string;
}): Promise<{ valid: true } | { valid: false; error: string }> {
  try {
    const response = await httpClient.sendRequest<{ ok?: boolean } | undefined>({
      method: HttpMethod.GET,
      url: telegramCommons.buildMethodUrl({ botToken, methodName: 'getMe' }),
      timeout: 10000,
      retries: 2,
    });
    if (response.body?.ok === true) {
      return { valid: true };
    }
    return notReached({ reason: 'the answer did not come from the Bot API', botToken });
  } catch (error) {
    if (error instanceof HttpError && WRONG_TOKEN_STATUSES.includes(error.response.status)) {
      return {
        valid: false,
        error: 'Telegram does not accept this bot token. Copy it again from BotFather.',
      };
    }
    return notReached({ reason: describeError(error), botToken });
  }
}

function notReached({ reason, botToken }: { reason: string; botToken: string }): {
  valid: false;
  error: string;
} {
  const token = botToken.trim();
  const safeReason = token === '' ? reason : reason.split(token).join('***');
  return {
    valid: false,
    error: `Telegram could not be reached to check this bot token: ${safeReason}`,
  };
}

function describeError(error: unknown): string {
  if (error instanceof HttpError) {
    const { status, body } = error.response;
    return hasDescription(body) ? body.description : `status ${status}`;
  }
  if (!(error instanceof Error)) {
    return String(error);
  }
  return error.cause instanceof Error
    ? `${error.message} (${error.cause.message})`
    : error.message;
}

function hasDescription(body: unknown): body is { description: string } {
  return (
    typeof body === 'object' &&
    body !== null &&
    'description' in body &&
    typeof body.description === 'string'
  );
}

const WRONG_TOKEN_STATUSES = [401, 404];
