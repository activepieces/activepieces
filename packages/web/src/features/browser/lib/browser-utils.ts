import { BROWSER_TOOL_NAMES, BrowserSessionState } from '@activepieces/shared';
import { t } from 'i18next';

import { ChatUIMessage, chatPartUtils } from '@/features/chat/lib/chat-types';

function errorMessage({ key }: { key: string | undefined }): string {
  switch (key) {
    case 'browserProviderKeyRejected':
      return t('browserProviderKeyRejected');
    case 'browserProviderUnreachable':
      return t('browserProviderUnreachable');
    case 'browserSessionsStillRunning':
      return t('browserSessionsStillRunning');
    case 'browserReadOnlyPreviewUnsupported':
      return t('browserReadOnlyPreviewUnsupported');
    case 'browserIdleTimeoutRange':
      return t('browserIdleTimeoutRange');
    case 'browserMaxDurationRange':
      return t('browserMaxDurationRange');
    case 'browserIdleExceedsMax':
      return t('browserIdleExceedsMax');
    default:
      return t('Something went wrong');
  }
}

function isSessionsStillRunning({ key }: { key: string | undefined }): boolean {
  return key === SESSIONS_STILL_RUNNING_KEY;
}

function msUntilRefresh({
  expiresAt,
}: {
  expiresAt: string | null | undefined;
}): number | false {
  if (!expiresAt) return false;
  const remaining = new Date(expiresAt).getTime() - Date.now();
  return Math.min(
    Math.max(remaining - VIEWER_REFRESH_MARGIN_MS, MIN_REFRESH_MS),
    MAX_REFRESH_MS,
  );
}

function isExpired({
  expiresAt,
}: {
  expiresAt: string | null | undefined;
}): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() <= Date.now();
}

function isSecureUrl({ url }: { url: string }): boolean {
  return url.startsWith('https://');
}

function hasBrowserToolPart({
  messages,
}: {
  messages: ChatUIMessage[];
}): boolean {
  return messages.some((message) =>
    message.parts.some(
      (part) =>
        chatPartUtils.isAnyToolPart(part) &&
        BROWSER_TOOL_NAMES.includes(chatPartUtils.getToolPartName(part)),
    ),
  );
}

function sessionPollMs({
  isStreaming,
  hasBrowserActivity,
  state,
}: {
  isStreaming: boolean;
  hasBrowserActivity: boolean;
  state: BrowserSessionState | undefined;
}): number | false {
  const running = state === BrowserSessionState.RUNNING;
  if (isStreaming && (hasBrowserActivity || running)) return STREAMING_POLL_MS;
  return running ? RUNNING_POLL_MS : false;
}

const RUNNING_POLL_MS = 10_000;
const STREAMING_POLL_MS = 3_000;
const SESSIONS_STILL_RUNNING_KEY = 'browserSessionsStillRunning';
const VIEWER_REFRESH_MARGIN_MS = 30_000;
const MIN_REFRESH_MS = 5_000;
const MAX_REFRESH_MS = 10 * 60_000;

export const browserUtils = {
  errorMessage,
  isSessionsStillRunning,
  msUntilRefresh,
  isExpired,
  isSecureUrl,
  hasBrowserToolPart,
  sessionPollMs,
};
