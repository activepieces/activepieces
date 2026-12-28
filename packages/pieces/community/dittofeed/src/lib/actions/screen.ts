import { createAction, Property } from '@activepieces/pieces-framework';
import { dittofeedAuth } from '../auth';
import { dittofeedClient } from '../common/client';
import { dittofeedProps } from '../common/props';

export const screenAction = createAction({
  name: 'screen',
  auth: dittofeedAuth,
  displayName: 'Screen Event',
  description: 'Track a screen view event.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: { description: 'Sends a screen event to Dittofeed recording that a user viewed a named mobile or in-app screen, optionally with properties. Use for app screen views; use the page action for web pages. Provide exactly one of userId or anonymousId plus the screen name. Each call appends a new event with a fresh messageId, so it is not idempotent.', idempotent: false },
  props: {
    userId: dittofeedProps.userIdProp(),
    anonymousId: dittofeedProps.anonymousIdProp(),
    name: Property.ShortText({
      displayName: 'Screen Name',
      required: true,
    }),
    properties: Property.Object({
      displayName: 'Screen Properties',
      required: false,
    }),
    timestamp: dittofeedProps.timestampProp(),
  },
  outputSchema: {
    fields: [
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'messageId', label: 'Message ID' },
      { key: 'name', label: 'Screen Name' },
      { key: 'userId', label: 'User ID' },
      { key: 'anonymousId', label: 'Anonymous ID' },
    ],
  },
  async run(context) {
    const { name, properties } = context.propsValue;
    const identity = dittofeedClient.resolveIdentity(context.propsValue);
    const timestamp = dittofeedClient.resolveTimestamp(context.propsValue);
    const messageId = dittofeedClient.messageId();
    await dittofeedClient.publicRequest({
      auth: context.auth.props,
      path: 'screen',
      operation: 'track screen view',
      body: { type: 'screen', messageId, ...identity, name: name ?? undefined, properties: properties ?? undefined, timestamp },
    });
    return { success: true, messageId, name: name ?? null, userId: identity.userId ?? null, anonymousId: identity.anonymousId ?? null };
  },
});
