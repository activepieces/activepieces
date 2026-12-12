import { createAction, Property } from '@activepieces/pieces-framework';
import { dittofeedAuth } from '../auth';
import { dittofeedClient } from '../common/client';
import { dittofeedProps } from '../common/props';

export const trackAction = createAction({
  name: 'track',
  auth: dittofeedAuth,
  displayName: 'Track Event',
  description: 'Track an event for a user.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: { description: 'Sends a track event to Dittofeed recording a named action a user performed (e.g. "Purchase Completed", "Signup"), optionally with event properties. Use to log behavior that drives segments and journeys. Provide exactly one of userId or anonymousId plus the event name. Each call appends a new event with a fresh messageId, so it is not idempotent.', idempotent: false },
  props: {
    userId: dittofeedProps.userIdProp(),
    anonymousId: dittofeedProps.anonymousIdProp(),
    event: Property.ShortText({
      displayName: 'Event Name',
      required: true,
    }),
    properties: Property.Object({
      displayName: 'Event Properties',
      required: false,
    }),
    timestamp: dittofeedProps.timestampProp(),
  },
  outputSchema: {
    fields: [
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'messageId', label: 'Message ID' },
      { key: 'event', label: 'Event Name' },
      { key: 'userId', label: 'User ID' },
      { key: 'anonymousId', label: 'Anonymous ID' },
    ],
  },
  async run(context) {
    const { event, properties } = context.propsValue;
    const identity = dittofeedClient.resolveIdentity(context.propsValue);
    const timestamp = dittofeedClient.resolveTimestamp(context.propsValue);
    const messageId = dittofeedClient.messageId();
    await dittofeedClient.publicRequest({
      auth: context.auth.props,
      path: 'track',
      operation: 'track event',
      body: { type: 'track', messageId, ...identity, event, properties: properties ?? undefined, timestamp },
    });
    return { success: true, messageId, event, userId: identity.userId ?? null, anonymousId: identity.anonymousId ?? null };
  },
});
