import { Client } from '@microsoft/microsoft-graph-client';
import dayjs from 'dayjs';

async function create({
  client,
  resource,
  notificationUrl,
  clientState,
}: {
  client: Client;
  resource: string;
  notificationUrl: string;
  clientState: string;
}): Promise<string> {
  const subscription: { id: string } = await client.api('/subscriptions').post({
    changeType: 'updated',
    notificationUrl,
    resource,
    expirationDateTime: nextExpiration(),
    clientState,
  });
  return subscription.id;
}

async function renew({ client, subscriptionId }: { client: Client; subscriptionId: string }): Promise<void> {
  await client.api(`/subscriptions/${subscriptionId}`).patch({ expirationDateTime: nextExpiration() });
}

async function remove({ client, subscriptionId }: { client: Client; subscriptionId: string }): Promise<void> {
  await client
    .api(`/subscriptions/${subscriptionId}`)
    .delete()
    .catch(() => undefined);
}

function hasNotificationFor({ body, clientState }: { body: unknown; clientState: string }): boolean {
  return isNotificationBody(body) && body.value.some((notification) => notification.clientState === clientState);
}

async function readDelta<T>({ client, link }: { client: Client; link: string }): Promise<{ items: T[]; deltaLink: string }> {
  const items: T[] = [];
  let next: string | undefined = link;
  let deltaLink = link;
  while (next) {
    const page: DeltaPage<T> = await client.api(next).get();
    items.push(...page.value);
    deltaLink = page['@odata.deltaLink'] ?? deltaLink;
    next = page['@odata.nextLink'];
  }
  return { items, deltaLink };
}

async function handshake({ payload }: { payload: { queryParams: Record<string, string> } }) {
  return {
    status: 200,
    body: payload.queryParams['validationToken'],
    headers: { 'Content-Type': 'text/plain' },
  };
}

function nextExpiration(): string {
  return dayjs().add(2, 'day').toISOString();
}

function isNotificationBody(body: unknown): body is { value: { clientState?: string }[] } {
  return typeof body === 'object' && body !== null && 'value' in body && Array.isArray(body.value);
}

export const graphSubscription = {
  create,
  renew,
  remove,
  hasNotificationFor,
  readDelta,
  handshake,
};

type DeltaPage<T> = {
  value: T[];
  '@odata.nextLink'?: string;
  '@odata.deltaLink'?: string;
};
