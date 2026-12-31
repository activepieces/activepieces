import { tryCatch } from '@activepieces/pieces-framework';
import { ChatDeleteResponse, WebClient } from '@slack/web-api';
import { getBotToken, requireUserToken, SlackAuthValue } from './auth-helpers';
import { processMessageTimestamp } from './utils';

export async function deleteMessage({ auth, channel, ts }: DeleteMessageParams): Promise<ChatDeleteResponse> {
  const messageTimestamp = processMessageTimestamp(ts);
  if (!messageTimestamp) {
    throw new Error('Invalid Timestamp Value.');
  }

  const message = { channel, ts: messageTimestamp };
  const asUser = await tryCatch(() => new WebClient(requireUserToken(auth)).chat.delete(message));
  if (!asUser.error) {
    return asUser.data;
  }
  if (!isCantDeleteMessageError(asUser.error)) {
    throw asUser.error;
  }

  const asBot = await tryCatch(() => new WebClient(getBotToken(auth)).chat.delete(message));
  if (asBot.error) {
    throw asUser.error;
  }
  return asBot.data;
}

function isCantDeleteMessageError(error: unknown): boolean {
  return (
    error instanceof Error &&
    'data' in error &&
    typeof error.data === 'object' &&
    error.data !== null &&
    'error' in error.data &&
    error.data.error === 'cant_delete_message'
  );
}

type DeleteMessageParams = {
  auth: SlackAuthValue;
  channel: string;
  ts: string;
};
