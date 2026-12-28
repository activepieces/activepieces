import {
  getAccessTokenOrThrow,
  HttpError,
  HttpMethod,
} from '@activepieces/pieces-common';
import { WebhookRenewStrategy } from '@activepieces/pieces-framework';
import { callClickUpApi, callClickupGetTask } from '../common';
import { ClickupEventType } from '../common/models';
import { clickUpRateLimit } from '../common/rate-limit';

async function enable({ store, storeKey, ...target }: LifecycleParams): Promise<void> {
  const own = await listOwn(target).catch(() => []);
  const matching = own.filter((webhook) => hasSameTarget({ webhook, target }));
  const kept = matching.find((webhook) => !isSuspended(webhook)) ?? matching[0];
  await store.put<StoredWebhook>(storeKey, await keepOrCreate({ kept, target }));
  await removeAll({ auth: target.auth, webhooks: own.filter((webhook) => webhook !== kept) });
}

async function disable({ auth, store, storeKey }: DisableParams): Promise<void> {
  const stored = await store.get<StoredWebhook>(storeKey);
  if (!stored) {
    return;
  }
  try {
    await callClickUpApi(
      HttpMethod.DELETE,
      `webhook/${stored.id}`,
      getAccessTokenOrThrow(auth),
      undefined
    );
  } catch (error) {
    if (statusOf(error) !== 404) {
      throw error;
    }
  }
}

async function renew({ store, storeKey, ...target }: LifecycleParams): Promise<void> {
  const stored = await store.get<StoredWebhook>(storeKey);
  const own = await clickUpRateLimit.retry({ request: () => listOwn(target) });
  const kept =
    own.find((webhook) => webhook.id === stored?.id) ??
    own.find((webhook) => hasSameTarget({ webhook, target }));
  const current = await keepOrCreate({ kept, target });
  if (current.id !== stored?.id) {
    await store.put<StoredWebhook>(storeKey, current);
  }
  await removeAll({
    auth: target.auth,
    webhooks: [
      ...own.filter((webhook) => webhook !== kept),
      ...unlistedPredecessor({ stored, own, target }),
    ],
  });
}

async function withTask({ auth, payload }: { auth: ClickupAuthValue; payload: unknown }): Promise<unknown> {
  if (!isRecord(payload) || typeof payload['task_id'] !== 'string') {
    return payload;
  }
  try {
    const task = await getTaskWithRetry({
      accessToken: getAccessTokenOrThrow(auth),
      taskId: payload['task_id'],
      rateLimitDelays: RATE_LIMIT_DELAYS_MS,
      serverErrorDelays: SERVER_ERROR_DELAYS_MS,
    });
    return { ...payload, task };
  } catch (error) {
    return { ...payload, task_error: describeLookupError(error) };
  }
}

function isStatusOfNewTask(payload: unknown): boolean {
  if (!isRecord(payload) || !Array.isArray(payload['history_items'])) {
    return false;
  }
  const items: unknown[] = payload['history_items'];
  return items.length > 0 && items.every(hasNoPreviousStatus);
}

async function create({ auth, workspaceId, webhookUrl, eventType, scope }: WebhookTarget): Promise<StoredWebhook> {
  const { body } = await callClickUpApi<StoredWebhook>(
    HttpMethod.POST,
    `team/${workspaceId}/webhook`,
    getAccessTokenOrThrow(auth),
    {
      endpoint: webhookUrl,
      events: [eventType],
      ...Object.fromEntries(Object.entries(scope).filter(([, id]) => Boolean(id))),
    }
  );
  return body;
}

async function listOwn({ auth, workspaceId, webhookUrl }: WebhookTarget): Promise<ClickupWebhook[]> {
  const { body } = await callClickUpApi<{ webhooks: ClickupWebhook[] }>(
    HttpMethod.GET,
    `team/${workspaceId}/webhook`,
    getAccessTokenOrThrow(auth),
    undefined
  );
  return body.webhooks.filter((webhook) => webhook.endpoint === webhookUrl);
}

async function keepOrCreate({ kept, target }: { kept?: ClickupWebhook; target: WebhookTarget }): Promise<StoredWebhook> {
  if (!kept) {
    return create(target);
  }
  if (isSuspended(kept)) {
    await callClickUpApi(
      HttpMethod.PUT,
      `webhook/${kept.id}`,
      getAccessTokenOrThrow(target.auth),
      { endpoint: target.webhookUrl, events: [target.eventType], status: 'active' }
    );
  }
  return { id: kept.id, webhook: kept };
}

async function removeAll({ auth, webhooks }: {
  auth: ClickupAuthValue;
  webhooks: { id: string }[];
}): Promise<void> {
  const accessToken = getAccessTokenOrThrow(auth);
  await Promise.allSettled(
    webhooks.map(({ id }) =>
      callClickUpApi(HttpMethod.DELETE, `webhook/${id}`, accessToken, undefined)
    )
  );
}

function unlistedPredecessor({ stored, own, target }: {
  stored: StoredWebhook | null;
  own: ClickupWebhook[];
  target: WebhookTarget;
}): StoredWebhook[] {
  const isUnlisted = !own.some((webhook) => webhook.id === stored?.id);
  return stored && isUnlisted && stored.webhook?.endpoint === target.webhookUrl
    ? [stored]
    : [];
}

async function getTaskWithRetry({ accessToken, taskId, rateLimitDelays, serverErrorDelays }: {
  accessToken: string;
  taskId: string;
  rateLimitDelays: number[];
  serverErrorDelays: number[];
}): Promise<unknown> {
  try {
    return await callClickupGetTask(accessToken, taskId);
  } catch (error) {
    const status = statusOf(error) ?? 0;
    const isRateLimit = status === 429;
    const isServerError = status >= 500;
    const [delay] = isRateLimit ? rateLimitDelays : isServerError ? serverErrorDelays : [];
    if (delay === undefined) {
      throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
    return getTaskWithRetry({
      accessToken,
      taskId,
      rateLimitDelays: isRateLimit ? rateLimitDelays.slice(1) : rateLimitDelays,
      serverErrorDelays: isServerError ? serverErrorDelays.slice(1) : serverErrorDelays,
    });
  }
}

function describeLookupError(error: unknown): string {
  const status = statusOf(error);
  if (!(error instanceof HttpError)) {
    return 'The task could not be loaded: ClickUp did not answer.';
  }
  const { body } = error.response;
  const reason = isRecord(body) && typeof body['err'] === 'string' ? `: ${body['err']}` : '';
  return `The task could not be loaded (status ${status})${reason}`;
}

function isSuspended(webhook: ClickupWebhook): boolean {
  return webhook.health?.status === 'suspended';
}

function hasSameTarget({ webhook, target }: { webhook: ClickupWebhook; target: WebhookTarget }): boolean {
  const placeIndex = MOST_SPECIFIC_FIRST.findIndex((key) => target.scope[key]);
  const place = MOST_SPECIFIC_FIRST[placeIndex];
  const narrowerPlaces = place ? MOST_SPECIFIC_FIRST.slice(0, placeIndex) : MOST_SPECIFIC_FIRST;
  const samePlace =
    narrowerPlaces.every((key) => !webhook[key]) &&
    (!place || String(webhook[place]) === String(target.scope[place]));
  return (
    samePlace &&
    webhook.events?.length === 1 &&
    webhook.events[0] === target.eventType
  );
}

function hasNoPreviousStatus(item: unknown): boolean {
  if (!isRecord(item)) {
    return false;
  }
  const before = item['before'];
  return before === null || (isRecord(before) && before['status'] === null);
}

function statusOf(error: unknown): number | undefined {
  return error instanceof HttpError ? error.response.status : undefined;
}

function renewConfiguration(triggerName: string): CronRenewConfiguration {
  const minute = [...triggerName].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 60;
  return { strategy: WebhookRenewStrategy.CRON, cronExpression: `${minute} */12 * * *` };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const RATE_LIMIT_DELAYS_MS = [5_000, 10_000, 15_000];
const SERVER_ERROR_DELAYS_MS = [1_000];
const MOST_SPECIFIC_FIRST: ClickupPlace[] = ['task_id', 'list_id', 'folder_id', 'space_id'];

export const clickupWebhook = { enable, disable, renew, withTask, isStatusOfNewTask, renewConfiguration };

export const CLICKUP_CONNECTION_NOTE =
  'Events stop if the connected ClickUp user is removed or disabled.';

export type ClickupPlace = 'space_id' | 'folder_id' | 'list_id' | 'task_id';

type CronRenewConfiguration = { strategy: WebhookRenewStrategy.CRON; cronExpression: string };
type ClickupAuthValue = Parameters<typeof getAccessTokenOrThrow>[0];
type Store = {
  put<T>(key: string, value: T): Promise<T>;
  get<T>(key: string): Promise<T | null>;
};
type WebhookTarget = {
  auth: ClickupAuthValue;
  workspaceId: unknown;
  webhookUrl: string;
  eventType: ClickupEventType;
  scope: Partial<Record<ClickupPlace, unknown>>;
};
type LifecycleParams = WebhookTarget & { store: Store; storeKey: string };
type DisableParams = { auth: ClickupAuthValue; store: Store; storeKey: string };
type ClickupWebhook = {
  id: string;
  endpoint?: string;
  events?: string[];
  health?: { status?: string };
} & Partial<Record<ClickupPlace, string | number | null>>;
type StoredWebhook = { id: string; webhook?: ClickupWebhook };
