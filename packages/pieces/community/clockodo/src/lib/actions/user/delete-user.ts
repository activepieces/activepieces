import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { clockodoCommon, makeClient, deletedResult } from '../../common';
import { clockodoAuth } from '../../auth';
import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';

export default createAction({
  auth: clockodoAuth,
  name: 'delete_user',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete User',
  description: 'Permanently deletes a user in Clockodo. The user must be set inactive first (Update User › Active Status = No).',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.deleted,
  aiMetadata: { description: 'Permanently delete a Clockodo user by their numeric user ID, together with all of their recorded times. The user must be inactive first (Update User with Active Status = No), otherwise Clockodo refuses. Destructive and not safely repeatable: a second call for the same ID fails because the user no longer exists. Confirm the correct ID before calling.', idempotent: false },
  props: {
    warning: Property.MarkDown({
      value: 'This cannot be undone. All recorded times of the user are deleted too. First set **Active Status** to No in **Update User**.',
      variant: MarkdownVariant.WARNING,
    }),
    user_id: {
      ...clockodoCommon.user_id(true, false),
      description: 'Only inactive users are listed.',
    },
  },
  async run({ auth, propsValue }) {
    const id = clockodoRequests.parseId({ value: propsValue.user_id, field: 'User' });
    await makeClient(auth.props).deleteUser(id);
    return deletedResult(id);
  },
});
