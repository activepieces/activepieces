import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { dittofeedAuth } from '../auth';
import { dittofeedClient, MAX_LIMIT } from '../common/client';

function toEvent({ item }: { item: unknown }) {
  const read = (key: string): unknown => (item && typeof item === 'object' ? Reflect.get(item, key) : undefined);
  return {
    messageId: read('messageId') ?? null,
    eventType: read('eventType') ?? null,
    event: read('event') ?? null,
    userId: read('userId') ?? null,
    anonymousId: read('anonymousId') ?? null,
    processingTime: read('processingTime') ?? null,
    eventTime: read('eventTime') ?? null,
    traits: read('traits') ?? null,
    properties: read('properties') ?? null,
  };
}

export const getUserEventsAction = createAction({
  name: 'get_user_events',
  auth: dittofeedAuth,
  displayName: 'Get User Events',
  description: 'Get the most recent events recorded for a user. Needs an Admin API Key.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: { description: 'Returns the most recent events Dittofeed recorded for one user (identify, track, page, screen, group) with event name, type, time and payload. Use to see what a user did or which traits were last sent. Returns at most 100 events per call. Read-only and idempotent. Requires the Admin API Key on the connection.', idempotent: true },
  props: {
    userId: Property.ShortText({
      displayName: 'User ID',
      required: true,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: `How many events to return (1 to ${MAX_LIMIT}, default 25).`,
      required: false,
    }),
  },
  outputSchema: {
    fields: [
      {
        key: 'events',
        label: 'Events',
        listItems: [
          { key: 'messageId', label: 'Message ID' },
          { key: 'eventType', label: 'Event Type' },
          { key: 'event', label: 'Event Name' },
          { key: 'userId', label: 'User ID' },
          { key: 'anonymousId', label: 'Anonymous ID' },
          { key: 'eventTime', label: 'Event Time' },
          { key: 'processingTime', label: 'Processing Time' },
          { key: 'traits', label: 'Traits' },
          { key: 'properties', label: 'Properties' },
        ],
      },
      { key: 'count', label: 'Count', format: 'number' },
    ],
  },
  async run(context) {
    const userId = context.propsValue.userId.trim();
    if (!userId) {
      throw new Error('User ID is required.');
    }
    const limit = dittofeedClient.resolveLimit(context.propsValue);
    const body = await dittofeedClient.adminRequest<unknown>({
      auth: context.auth.props,
      method: HttpMethod.GET,
      path: 'events',
      operation: 'get user events',
      query: { userId, limit: String(limit) },
    });
    const events = dittofeedClient.pickArray({ body, keys: ['events', 'items'] }).slice(0, limit).map((item) => toEvent({ item }));
    return { events, count: events.length };
  },
});
