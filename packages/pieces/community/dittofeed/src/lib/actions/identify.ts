import { createAction, Property } from '@activepieces/pieces-framework';
import { dittofeedAuth } from '../auth';
import { dittofeedClient } from '../common/client';
import { dittofeedProps } from '../common/props';

export const identifyAction = createAction({
  name: 'identify',
  auth: dittofeedAuth,
  displayName: 'Identify User',
  description: 'Identify a user in Dittofeed.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: { description: 'Sends an identify event to Dittofeed that links a userId (or anonymousId for a logged-out visitor) to a set of traits (e.g. email, name, attributes), creating or updating that user profile. Use to register a user or refresh trait data before tracking activity. Provide exactly one of userId or anonymousId. Each call posts a new event with a fresh messageId, so it is not idempotent.', idempotent: false },
  props: {
    userId: dittofeedProps.userIdProp(),
    anonymousId: dittofeedProps.anonymousIdProp(),
    traits: Property.Object({
      displayName: 'User Traits',
      required: false,
    }),
    timestamp: dittofeedProps.timestampProp(),
  },
  outputSchema: {
    fields: [
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'messageId', label: 'Message ID' },
      { key: 'userId', label: 'User ID' },
      { key: 'anonymousId', label: 'Anonymous ID' },
    ],
  },
  async run(context) {
    const { traits } = context.propsValue;
    const identity = dittofeedClient.resolveIdentity(context.propsValue);
    const timestamp = dittofeedClient.resolveTimestamp(context.propsValue);
    const messageId = dittofeedClient.messageId();
    await dittofeedClient.publicRequest({
      auth: context.auth.props,
      path: 'identify',
      operation: 'identify user',
      body: { type: 'identify', messageId, ...identity, traits: traits ?? undefined, timestamp },
    });
    return { success: true, messageId, userId: identity.userId ?? null, anonymousId: identity.anonymousId ?? null };
  },
});
