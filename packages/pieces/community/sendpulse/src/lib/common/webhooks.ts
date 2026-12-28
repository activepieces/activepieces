import { isNil, Store } from '@activepieces/pieces-framework';
import { createWebhook, deleteWebhook, SendPulseAuthProps } from './client';

async function deleteStoredWebhook({ auth, store }: { auth: SendPulseAuthProps; store: Store }): Promise<void> {
  const webhookId = await store.get<string | number>(WEBHOOK_ID_KEY);
  if (isNil(webhookId)) {
    return;
  }
  await deleteWebhook({ auth, webhookId: String(webhookId) });
  await store.delete(WEBHOOK_ID_KEY);
}

export async function enableWebhook({ auth, store, url, action }: { auth: SendPulseAuthProps; store: Store; url: string; action: string }): Promise<void> {
  await deleteStoredWebhook({ auth, store });
  const webhookId = await createWebhook({ auth, url, action });
  await store.put(WEBHOOK_ID_KEY, webhookId);
}

export async function disableWebhook({ auth, store }: { auth: SendPulseAuthProps; store: Store }): Promise<void> {
  await deleteStoredWebhook({ auth, store });
  await store.delete('mailing_list_id');
}

const WEBHOOK_ID_KEY = 'webhook_id';
