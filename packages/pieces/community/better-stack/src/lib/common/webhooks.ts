import { HttpMethod } from '@activepieces/pieces-common';
import { Store } from '@activepieces/pieces-framework';
import { betterStackApi, BetterStackApiError } from './client';

export const betterStackWebhooks = { enable, disable, receive, flatEvent };

async function enable({
  token,
  store,
  webhookUrl,
  name,
  toggle,
}: {
  token: string;
  store: Store;
  webhookUrl: string;
  name: string;
  toggle: string | undefined;
}): Promise<void> {
  await disable({ token, store });
  const created = await betterStackApi.one({
    token,
    method: HttpMethod.POST,
    path: betterStackApi.PATHS.webhooks,
    body: {
      url: webhookUrl,
      name,
      ...(toggle === undefined
        ? { trigger_type: 'monitor_change' }
        : {
            trigger_type: 'incident_change',
            ...Object.fromEntries(INCIDENT_TOGGLES.map((item) => [item, item === toggle])),
          }),
    },
  });
  const id = betterStackApi.text(created['id']);
  if (id === undefined) {
    throw new Error('Better Stack created no outgoing webhook, or returned it without its ID.');
  }
  await store.put(STORE_KEY, { id });
}

async function disable({ token, store }: { token: string; store: Store }): Promise<void> {
  const saved = await store.get<unknown>(STORE_KEY);
  const id = betterStackApi.isRecord(saved) ? betterStackApi.text(saved['id']) : undefined;
  if (id === undefined) {
    return;
  }
  try {
    await betterStackApi.call({
      token,
      method: HttpMethod.DELETE,
      path: `${betterStackApi.PATHS.webhooks}/${encodeURIComponent(id)}`,
    });
  } catch (error) {
    if (!(error instanceof BetterStackApiError) || error.status !== 404) {
      throw error;
    }
  }
  await store.delete(STORE_KEY);
}

function receive({ body, withComment }: { body: unknown; withComment: boolean }): Record<string, unknown>[] {
  return betterStackApi.isRecord(body) && betterStackApi.isRecord(body['data']) ? [flatEvent({ body, withComment })] : [];
}

function flatEvent({ body, withComment }: { body: Record<string, unknown>; withComment: boolean }): Record<string, unknown> {
  return {
    event: betterStackApi.text(body['event']) ?? null,
    ...betterStackApi.flat(betterStackApi.isRecord(body['data']) ? body['data'] : {}),
    ...(withComment ? commentFields(body['comment']) : {}),
  };
}

function commentFields(value: unknown): Record<string, unknown> {
  const comment = betterStackApi.isRecord(value) ? value : {};
  const attributes = betterStackApi.isRecord(comment['attributes']) ? comment['attributes'] : comment;
  return {
    comment_id: comment['id'] ?? null,
    ...Object.fromEntries(COMMENT_FIELDS.map((field) => [`comment_${field}`, attributes[field] ?? null])),
  };
}

const STORE_KEY = 'better_stack_webhook';
const INCIDENT_TOGGLES = [
  'on_incident_started',
  'on_incident_acknowledged',
  'on_incident_resolved',
  'on_incident_reopened',
  'on_incident_comment',
];
const COMMENT_FIELDS = ['content', 'created_at', 'updated_at', 'user_id', 'user_email'];
