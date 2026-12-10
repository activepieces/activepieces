import { HttpMethod } from '@activepieces/pieces-common';
import { OAuth2PropertyValue } from '@activepieces/pieces-framework';
import { hootsuiteApiCall } from './index';

async function listMessagesInWindow({
  auth,
  state,
  startMs,
  endMs,
  deadlineMs,
  maxPages,
  startCursor,
}: {
  auth: OAuth2PropertyValue;
  state: MessageState;
  startMs: number;
  endMs: number;
  deadlineMs: number;
  maxPages: number;
  startCursor?: string;
}): Promise<WindowResult> {
  const messages: HootsuiteMessage[] = [];
  let cursor: string | undefined = startCursor;
  for (let page = 0; page < maxPages; page++) {
    const remaining = deadlineMs - Date.now();
    if (remaining < MIN_REQUEST_BUDGET_MS) {
      return { messages, complete: false, nextCursor: cursor };
    }
    const queryParams: Record<string, string> = {
      startTime: new Date(startMs).toISOString(),
      endTime: new Date(endMs).toISOString(),
      state,
      limit: String(PAGE_SIZE),
    };
    if (cursor) {
      queryParams['cursor'] = cursor;
    }
    const response = await hootsuiteApiCall<MessagesResponse>({
      auth,
      method: HttpMethod.GET,
      path: '/messages',
      queryParams,
      timeout: Math.min(REQUEST_TIMEOUT_MS, remaining),
    });
    for (const message of response.body.data ?? []) {
      if (message && message.id && message.state === state) {
        messages.push(message);
      }
    }
    const next = response.body.metadata?.cursor?.next;
    if (!next) {
      return { messages, complete: true, nextCursor: undefined };
    }
    cursor = next;
  }
  return { messages, complete: false, nextCursor: cursor };
}

function messageTimeMs(message: HootsuiteMessage): number {
  if (!message.scheduledSendTime) {
    return Number.NaN;
  }
  return Date.parse(message.scheduledSendTime);
}

function socialProfileIdsOf(message: HootsuiteMessage): string {
  if (message.socialProfile?.id) {
    return String(message.socialProfile.id);
  }
  return (message.socialProfileIds ?? []).join(', ');
}

function toScheduledOutput(message: HootsuiteMessage) {
  return {
    id: message.id,
    state: message.state,
    scheduled_send_time: message.scheduledSendTime ?? null,
    text: message.text ?? null,
    social_profile_ids: socialProfileIdsOf(message),
  };
}

function toPublishedOutput(message: HootsuiteMessage) {
  return {
    id: message.id,
    state: message.state,
    send_time: message.scheduledSendTime ?? null,
    text: message.text ?? null,
    post_url: message.postUrl ?? null,
    social_profile_ids: socialProfileIdsOf(message),
  };
}

const PAGE_SIZE = 100;
const REQUEST_TIMEOUT_MS = 15_000;
const MIN_REQUEST_BUDGET_MS = 3_000;
const POLL_DEADLINE_MS = 45_000;
const MAX_WINDOW_MS = 28 * 24 * 60 * 60 * 1000;

type MessageState = 'SCHEDULED' | 'SENT';

type HootsuiteMessage = {
  id: string;
  state: string;
  scheduledSendTime?: string;
  text?: string;
  postUrl?: string;
  socialProfile?: { id?: string | number };
  socialProfileIds?: string[];
};

type WindowResult = {
  messages: HootsuiteMessage[];
  complete: boolean;
  nextCursor: string | undefined;
};

type MessagesResponse = {
  data?: HootsuiteMessage[];
  metadata?: { cursor?: { next?: string | null; previous?: string | null } };
};

export const hootsuiteMessages = {
  listMessagesInWindow,
  messageTimeMs,
  toScheduledOutput,
  toPublishedOutput,
  POLL_DEADLINE_MS,
  MAX_WINDOW_MS,
};

export type { HootsuiteMessage };
