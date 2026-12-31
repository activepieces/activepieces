import { Store } from '@activepieces/pieces-framework';
import { LinearDocument } from '@linear/sdk';
import { makeClient } from './client';
import { LinearAuth, linearGraphql } from './graphql';
import { WEBHOOK_CREATE_MUTATION } from './queries';

async function register({ auth, store, storeKey, input }: RegisterParams): Promise<string> {
  const client = makeClient(auth);
  const webhookId = await createWebhook({ client, input });
  try {
    await store.put<WebhookInformation>(storeKey, { webhookId, ...(input.secret ? { secret: input.secret } : {}) });
  } catch (error) {
    await client.deleteWebhook(webhookId).catch(() => undefined);
    throw error;
  }
  return webhookId;
}

async function registerForTeams({ teamIds, input, ...params }: RegisterForTeamsParams): Promise<void> {
  if (teamIds.length === 0) {
    await register({ ...params, input: { ...input, allPublicTeams: true } });
    return;
  }
  const client = makeClient(params.auth);
  const teamWebhooks: TeamWebhook[] = [];
  try {
    for (const teamId of new Set(teamIds)) {
      const webhookId = await createWebhook({ client, input: { ...input, teamId } }).catch(async (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Could not watch the team "${await teamNameOf({ client, teamId })}". The owner of the API key must also be able to manage this team. ${message}`);
      });
      teamWebhooks.push({ teamId, webhookId });
    }
    await params.store.put<WebhookInformation>(params.storeKey, { teamWebhooks });
  } catch (error) {
    await Promise.all(teamWebhooks.map(({ webhookId }) => client.deleteWebhook(webhookId).catch(() => undefined)));
    throw error;
  }
}

async function claimEvent({ store, storeKey, eventKey }: ClaimEventParams): Promise<boolean> {
  const seenEvents = (await store.get<string[]>(seenEventsKey(storeKey))) ?? [];
  if (seenEvents.includes(eventKey)) {
    return false;
  }
  await store.put<string[]>(seenEventsKey(storeKey), [...seenEvents, eventKey].slice(-MAX_SEEN_EVENTS));
  return true;
}

async function unregister({ auth, store, storeKey }: UnregisterParams): Promise<void> {
  const stored = await store.get<WebhookInformation>(storeKey);
  const webhookIds = [
    ...(stored?.webhookId ? [stored.webhookId] : []),
    ...(stored?.teamWebhooks ?? []).map((webhook) => webhook.webhookId),
  ];
  const client = makeClient(auth);
  const deletions = await Promise.allSettled(webhookIds.map((webhookId) => deleteWebhookIfPresent({ client, webhookId })));
  const failed = deletions.find((deletion): deletion is PromiseRejectedResult => deletion.status === 'rejected');
  if (failed) {
    throw failed.reason;
  }
  await store.delete(storeKey);
  await store.delete(seenEventsKey(storeKey));
}

function seenEventsKey(storeKey: string): string {
  return `${storeKey}_seen_events`;
}

async function teamNameOf({ client, teamId }: { client: ReturnType<typeof makeClient>; teamId: string }): Promise<string> {
  const result = await client.typedRequest<{ team: { name: string } | null }>(TEAM_NAME_QUERY, { id: teamId }).catch(() => undefined);
  return result?.data?.team?.name ?? teamId;
}

async function createWebhook({
  client,
  input,
}: {
  client: ReturnType<typeof makeClient>;
  input: LinearDocument.WebhookCreateInput;
}): Promise<string> {
  const result = await client.typedRequest<WebhookCreateData>(WEBHOOK_CREATE_MUTATION, { input }).catch((error: unknown) => {
    throw toEnableError(error);
  });
  const payload = result.data?.webhookCreate;
  const webhook = payload?.success === true ? payload.webhook : undefined;
  if (!webhook?.id) {
    throw new Error(REFUSED_MESSAGE);
  }
  return webhook.id;
}

function toEnableError(error: unknown): Error {
  const type = typeof error === 'object' && error !== null && 'type' in error ? error.type : undefined;
  const message = error instanceof Error ? error.message : String(error);
  if (type === 'Forbidden' || type === 'AuthenticationError') {
    return new Error(`${REFUSED_MESSAGE} Linear said: ${message}`);
  }
  return new Error(`Linear could not create the webhook: ${message}`);
}

async function deleteWebhookIfPresent({
  client,
  webhookId,
}: {
  client: ReturnType<typeof makeClient>;
  webhookId: string;
}): Promise<void> {
  try {
    await client.deleteWebhook(webhookId);
  } catch (error) {
    if (!linearGraphql.isNotFoundError(error)) {
      throw error;
    }
  }
}

const MAX_SEEN_EVENTS = 200;
const TEAM_NAME_QUERY = 'query TeamName($id: String!) { team(id: $id) { name } }';
const REFUSED_MESSAGE =
  'Linear refused to create the webhook. Webhooks need a personal API key created by a workspace admin, with the Admin permission (or Full access).';

export const linearWebhook = {
  register,
  registerForTeams,
  claimEvent,
  unregister,
};

type RegisterParams = {
  auth: LinearAuth;
  store: Store;
  storeKey: string;
  input: LinearDocument.WebhookCreateInput;
};

type RegisterForTeamsParams = Omit<RegisterParams, 'input'> & {
  teamIds: string[];
  input: Omit<LinearDocument.WebhookCreateInput, 'teamId' | 'allPublicTeams' | 'secret'>;
};

type ClaimEventParams = {
  store: Store;
  storeKey: string;
  eventKey: string;
};

type UnregisterParams = {
  auth: LinearAuth;
  store: Store;
  storeKey: string;
};

type WebhookCreateData = {
  webhookCreate: { success: boolean; webhook: { id: string } | null } | null;
};

type TeamWebhook = {
  teamId: string;
  webhookId: string;
};

type WebhookInformation = {
  webhookId?: string;
  secret?: string;
  teamWebhooks?: TeamWebhook[];
};
