import { tryCatch } from '@activepieces/pieces-framework';
import { WebClient } from '@slack/web-api';

export async function findFileMessage({ token, fileId, channel }: { token: string; fileId: string; channel: string }) {
  const client = new WebClient(token, {
    timeout: LOOKUP_REQUEST_TIMEOUT_MS,
    retryConfig: { retries: 0 },
    rejectRateLimitedCalls: true,
  });

  for (let attempt = 0; attempt < LOOKUP_ATTEMPTS; attempt++) {
    const { data, error } = await tryCatch(() => client.files.info({ file: fileId }));
    if (error) {
      return undefined;
    }
    const shares = data.file?.shares;
    const share = (shares?.public?.[channel] ?? shares?.private?.[channel])?.[0];
    if (share?.ts) {
      return { ts: share.ts, thread_ts: share.thread_ts, user: share.share_user_id };
    }
    await new Promise((resolve) => setTimeout(resolve, LOOKUP_DELAY_MS));
  }
  return undefined;
}

const LOOKUP_ATTEMPTS = 6;
const LOOKUP_DELAY_MS = 500;
const LOOKUP_REQUEST_TIMEOUT_MS = 3000;
