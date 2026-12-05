import { createAction, Property } from '@activepieces/pieces-framework';
import { dittofeedAuth } from '../auth';
import { dittofeedClient } from '../common/client';
import { dittofeedProps } from '../common/props';

export const groupAction = createAction({
  name: 'group',
  auth: dittofeedAuth,
  displayName: 'Assign User to Group',
  description: 'Link a user to a group, such as a company or team, with optional group traits.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: { description: 'Sends a group event to Dittofeed that links a user (userId or anonymousId) to a group such as a company, team or account, optionally with group traits. Use to model account-level membership for segmentation. Provide exactly one of userId or anonymousId plus the groupId. Each call appends a new event with a fresh messageId, so it is not idempotent.', idempotent: false },
  props: {
    userId: dittofeedProps.userIdProp(),
    anonymousId: dittofeedProps.anonymousIdProp(),
    groupId: Property.ShortText({
      displayName: 'Group ID',
      description: 'Your ID for the group, for example a company or account ID.',
      required: true,
    }),
    traits: Property.Object({
      displayName: 'Group Traits',
      required: false,
    }),
    timestamp: dittofeedProps.timestampProp(),
  },
  outputSchema: {
    fields: [
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'messageId', label: 'Message ID' },
      { key: 'groupId', label: 'Group ID' },
      { key: 'userId', label: 'User ID' },
      { key: 'anonymousId', label: 'Anonymous ID' },
    ],
  },
  async run(context) {
    const { groupId, traits } = context.propsValue;
    const identity = dittofeedClient.resolveIdentity(context.propsValue);
    const timestamp = dittofeedClient.resolveTimestamp(context.propsValue);
    const messageId = dittofeedClient.messageId();
    await dittofeedClient.publicRequest({
      auth: context.auth.props,
      path: 'group',
      operation: 'assign user to group',
      body: { type: 'group', messageId, ...identity, groupId, traits: traits ?? undefined, timestamp },
    });
    return { success: true, messageId, groupId, userId: identity.userId ?? null, anonymousId: identity.anonymousId ?? null };
  },
});
