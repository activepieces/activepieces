import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { dittofeedAuth } from '../auth';
import { dittofeedClient } from '../common/client';

export const deleteUserAction = createAction({
  name: 'delete_user',
  auth: dittofeedAuth,
  displayName: 'Delete User',
  description: "Permanently delete a user and their data from Dittofeed. Removes the user's events; the user may still appear in Dittofeed's user list until properties are recomputed. Needs an Admin API Key.",
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: { description: "Permanently deletes a Dittofeed user's events. This cannot be undone. The user may still appear in Dittofeed's user list until properties are recomputed. Use only when the user explicitly asks to delete a profile, for example a GDPR erasure request. Deleting an already deleted user succeeds again, so it is idempotent. Requires the Admin API Key on the connection.", idempotent: true },
  props: {
    userId: Property.ShortText({
      displayName: 'User ID',
      description: 'The ID of the user to delete.',
      required: true,
    }),
  },
  outputSchema: {
    fields: [
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'deletedUserIds', label: 'Deleted User IDs' },
    ],
  },
  async run(context) {
    const userId = context.propsValue.userId.trim();
    if (!userId) {
      throw new Error('User ID is required.');
    }
    await dittofeedClient.adminRequest<unknown>({
      auth: context.auth.props,
      method: HttpMethod.DELETE,
      path: 'users',
      operation: 'delete user',
      body: { userIds: [userId] },
    });
    return { success: true, deletedUserIds: [userId] };
  },
});
