import { isNil, Store } from '@activepieces/pieces-framework';
import { createWebhook, deleteWebhook, isAuthenticationFailure, isRateLimitError, listWebhookIds, SendPulseAuthProps, sendpulseErrorStatus } from './client';

function mayStillExist(error: unknown): boolean {
  const status = sendpulseErrorStatus(error);
  return isAuthenticationFailure(error) || isRateLimitError(error) || status === null || status === 0 || status === 401 || status === 408 || status >= 500;
}

async function removeWebhook({ auth, webhookId }: { auth: SendPulseAuthProps; webhookId: string }): Promise<void> {
  try {
    await deleteWebhook({ auth, webhookId });
  } catch (error) {
    if (!mayStillExist(error)) {
      return;
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`An earlier SendPulse webhook of this flow (ID ${webhookId}) could not be removed. Check the SendPulse connection and try again in a few minutes. If it keeps failing, delete that webhook in your SendPulse account. Details: ${reason}`);
  }
}

async function removeStoredWebhook({ auth, store }: { auth: SendPulseAuthProps; store: Store }): Promise<void> {
  const stored = await store.get<string | number>(WEBHOOK_ID_KEY);
  if (isNil(stored)) {
    return;
  }
  const webhookId = String(stored);
  if (/^\d+$/.test(webhookId)) {
    await removeWebhook({ auth, webhookId });
  }
  await store.delete(WEBHOOK_ID_KEY);
}

async function findWebhooksOfFlow({ auth, url }: { auth: SendPulseAuthProps; url: string }): Promise<string[]> {
  try {
    return await listWebhookIds({ auth, url });
  } catch (error) {
    if (mayStillExist(error)) {
      throw error;
    }
    return [];
  }
}

export async function enableWebhook({ auth, store, url, action }: { auth: SendPulseAuthProps; store: Store; url: string; action: string }): Promise<void> {
  await removeStoredWebhook({ auth, store });
  for (const webhookId of await findWebhooksOfFlow({ auth, url })) {
    await removeWebhook({ auth, webhookId });
  }
  const webhookId = await createWebhook({ auth, url, action });
  await store.put(WEBHOOK_ID_KEY, webhookId);
}

export async function disableWebhook({ auth, store }: { auth: SendPulseAuthProps; store: Store }): Promise<void> {
  await removeStoredWebhook({ auth, store });
  await store.delete('mailing_list_id');
}

const WEBHOOK_ID_KEY = 'webhook_id';
