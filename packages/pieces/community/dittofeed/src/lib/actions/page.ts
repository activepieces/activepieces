import { createAction, Property } from '@activepieces/pieces-framework';
import { dittofeedAuth } from '../auth';
import { dittofeedClient } from '../common/client';
import { dittofeedProps } from '../common/props';

export const pageAction = createAction({
  name: 'page',
  auth: dittofeedAuth,
  displayName: 'Track Page View',
  description: 'Record that a user viewed a web page.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: { description: 'Sends a page event to Dittofeed recording that a user viewed a web page, optionally with a page name and properties such as url, path or referrer. Use for website page views; use the screen action for mobile app screens. Provide exactly one of userId or anonymousId. Each call appends a new event with a fresh messageId, so it is not idempotent.', idempotent: false },
  props: {
    userId: dittofeedProps.userIdProp(),
    anonymousId: dittofeedProps.anonymousIdProp(),
    name: Property.ShortText({
      displayName: 'Page Name',
      required: false,
    }),
    properties: Property.Object({
      displayName: 'Page Properties',
      required: false,
    }),
    timestamp: dittofeedProps.timestampProp(),
  },
  outputSchema: {
    fields: [
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'messageId', label: 'Message ID' },
      { key: 'name', label: 'Page Name' },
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
      path: 'page',
      operation: 'track page view',
      body: { type: 'page', messageId, ...identity, name: name ?? undefined, properties: properties ?? undefined, timestamp },
    });
    return { success: true, messageId, name: name ?? null, userId: identity.userId ?? null, anonymousId: identity.anonymousId ?? null };
  },
});
