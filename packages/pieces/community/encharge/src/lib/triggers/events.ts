import { HttpMethod } from '@activepieces/pieces-common';
import { createTrigger, Store, TriggerStrategy } from '@activepieces/pieces-framework';
import { enchargeAuth } from '../auth';
import { enchargeApi, EnchargeApiError } from '../common/client';
import { enchargeProps } from '../common/props';

export const enchargeTriggers = [...personEvents().map(personTrigger), ...tagEvents().map(tagTrigger)];

function personTrigger({ name, displayName, eventType, when }: PersonEvent) {
  const sampleData = sample({ eventType, eventPayload: {} });
  return createTrigger({
    auth: enchargeAuth,
    name,
    classification: 'READ',
    displayName,
    description: `Triggers when ${when}`,
    aiMetadata: {
      description: `Fires within seconds when ${when}, once per person, with all the fields of the person. Encharge sends it through an event subscription that this trigger creates when the flow is turned on and removes when it is turned off.`,
    },
    type: TriggerStrategy.WEBHOOK,
    props: {},
    sampleData,
    async onEnable(context) {
      await enable({ apiKey: context.auth.props.apiKey, store: context.store, webhookUrl: context.webhookUrl, eventType });
    },
    async onDisable(context) {
      await disable({ apiKey: context.auth.props.apiKey, store: context.store });
    },
    async run(context) {
      return deliveryRows({ body: context.payload.body, eventType });
    },
    async test(context) {
      return recent({ apiKey: context.auth.props.apiKey, eventType, eventPayload: {}, sampleData });
    },
  });
}

function tagTrigger({ name, displayName, prefix, when }: TagEvent) {
  const sampleData = sample({ eventType: `${prefix}customer`, eventPayload: { tag: 'customer' } });
  return createTrigger({
    auth: enchargeAuth,
    name,
    classification: 'READ',
    displayName,
    description: `Triggers when ${when}`,
    aiMetadata: {
      description: `Fires within seconds when ${when}, once per person, with all the fields of the person and the tag in Event Tag. It watches one tag; use one trigger per tag. Encharge sends it through an event subscription that this trigger creates when the flow is turned on and removes when it is turned off.`,
    },
    type: TriggerStrategy.WEBHOOK,
    props: {
      tag: enchargeProps.tag({ description: 'The tag to watch. The flow runs only for this tag.' }),
    },
    sampleData,
    async onEnable(context) {
      await enable({
        apiKey: context.auth.props.apiKey,
        store: context.store,
        webhookUrl: context.webhookUrl,
        eventType: tagEventType({ prefix, tag: context.propsValue.tag }),
      });
    },
    async onDisable(context) {
      await disable({ apiKey: context.auth.props.apiKey, store: context.store });
    },
    async run(context) {
      return deliveryRows({ body: context.payload.body, eventType: tagEventType({ prefix, tag: context.propsValue.tag }) });
    },
    async test(context) {
      const tag = enchargeApi.text(context.propsValue.tag) ?? 'customer';
      return recent({ apiKey: context.auth.props.apiKey, eventType: `${prefix}${tag}`, eventPayload: { tag }, sampleData });
    },
  });
}

async function enable({
  apiKey,
  store,
  webhookUrl,
  eventType,
}: {
  apiKey: string;
  store: Store;
  webhookUrl: string;
  eventType: string;
}): Promise<void> {
  await disable({ apiKey, store });
  const created = await enchargeApi.call({
    apiKey,
    method: HttpMethod.POST,
    path: '/event-subscriptions',
    body: { eventType, url: webhookUrl },
  });
  const subscription = enchargeApi.isRecord(created) && enchargeApi.isRecord(created['subscription']) ? created['subscription'] : {};
  const id = enchargeApi.text(subscription['id']);
  if (id === undefined) {
    throw new Error('Encharge did not return the event subscription it created, so the trigger cannot be turned on.');
  }
  await store.put(STORE_KEY, id);
}

async function disable({ apiKey, store }: { apiKey: string; store: Store }): Promise<void> {
  const id = enchargeApi.text(await store.get<unknown>(STORE_KEY));
  if (id === undefined) {
    return;
  }
  try {
    await enchargeApi.call({ apiKey, method: HttpMethod.DELETE, path: `/event-subscriptions/${encodeURIComponent(id)}` });
  } catch (error) {
    if (!(error instanceof EnchargeApiError) || error.status !== 404) {
      throw error;
    }
  }
  await store.delete(STORE_KEY);
}

async function recent({
  apiKey,
  eventType,
  eventPayload,
  sampleData,
}: {
  apiKey: string;
  eventType: string;
  eventPayload: Record<string, unknown>;
  sampleData: Record<string, unknown>;
}): Promise<Record<string, unknown>[]> {
  const body = await enchargeApi.call({ apiKey, method: HttpMethod.GET, path: '/people/all', query: { limit: '3' } });
  const found = deliveryRows({ body: { endUserData: enchargeApi.isRecord(body) ? body['people'] : [], eventPayload }, eventType });
  return found.length > 0 ? found : [sampleData];
}

function deliveryRows({ body, eventType }: { body: unknown; eventType: string }): Record<string, unknown>[] {
  if (!enchargeApi.isRecord(body)) {
    return [];
  }
  const event = {
    event_type: enchargeApi.text(body['eventType']) ?? eventType,
    ...(enchargeApi.isRecord(body['eventPayload']) ? enchargeApi.flat({ value: body['eventPayload'], prefix: 'event_' }) : {}),
  };
  return enchargeApi.rows(enchargeApi.records(body['endUserData'])).map((person) => ({ ...person, ...event }));
}

function tagEventType({ prefix, tag }: { prefix: string; tag: unknown }): string {
  const name = enchargeApi.text(tag);
  if (name === undefined) {
    throw new Error('Choose the tag to watch.');
  }
  return `${prefix}${name}`;
}

function sample({ eventType, eventPayload }: { eventType: string; eventPayload: Record<string, unknown> }): Record<string, unknown> {
  return deliveryRows({
    body: {
      eventType,
      eventPayload,
      endUserData: [
        {
          id: '934d4608-dce3-423e-815a-e6a4cc64b930',
          email: 'jane@example.com',
          userId: '1042',
          firstName: 'Jane',
          lastName: 'Doe',
          name: 'Jane Doe',
          tags: 'customer,newsletter',
          leadScore: 0,
          createdAt: '2026-11-20T19:05:09.375Z',
          updatedAt: '2026-11-20T19:05:09.387Z',
          lastActivity: '2026-11-20T19:05:09.385Z',
        },
      ],
    },
    eventType,
  })[0];
}

function personEvents(): PersonEvent[] {
  return [
    { name: 'new_person', displayName: 'New Person', eventType: 'newUser', when: 'a person is created in Encharge' },
    { name: 'updated_person', displayName: 'Updated Person', eventType: 'updatedUser', when: 'a person is updated in Encharge' },
    {
      name: 'person_unsubscribed',
      displayName: 'Person Unsubscribed',
      eventType: 'unsubscribedUser',
      when: 'a person unsubscribes from the emails Encharge sends',
    },
  ];
}

function tagEvents(): TagEvent[] {
  return [
    { name: 'tag_added_to_person', displayName: 'Tag Added to Person', prefix: 'added-tag-', when: 'the chosen tag is added to a person' },
    {
      name: 'tag_removed_from_person',
      displayName: 'Tag Removed from Person',
      prefix: 'removed-tag-',
      when: 'the chosen tag is removed from a person',
    },
  ];
}

const STORE_KEY = 'encharge_subscription';

type PersonEvent = { name: string; displayName: string; eventType: string; when: string };
type TagEvent = { name: string; displayName: string; prefix: string; when: string };
