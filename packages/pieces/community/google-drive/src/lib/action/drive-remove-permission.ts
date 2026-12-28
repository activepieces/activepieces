import { Property, createAction } from '@activepieces/pieces-framework';
import { googleDriveAuth, createGoogleClient } from '../auth';
import { drive as googleDrive } from '@googleapis/drive';
import { drivePermissions } from '../common/permissions';
import { driveRemovePermissionOutputSchema } from '../output-schemas';

export const driveRemovePermission = createAction({
  auth: googleDriveAuth,
  name: 'drive_remove_permission',
  classification: 'DESTRUCTIVE',
  displayName: 'Remove Permission',
  description: 'Revoke a role from a user on a Drive file or folder.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Revokes a specific role from a user (matched by email and role) on a file or folder, resolving the permission ID internally. Use to unshare or remove access; to lower a role instead of removing it use drive_update_permission. Safe to retry — if no matching permission exists it is a no-op.',
    idempotent: true,
  },
  outputSchema: driveRemovePermissionOutputSchema,
  props: {
    file_id: Property.ShortText({
      displayName: 'File or Folder ID',
      description:
        'The ID of the file or folder to remove the permission from. Resolve it via drive_search_files or drive_get_file.',
      required: true,
    }),
    user_email: Property.ShortText({
      displayName: 'User Email',
      description: 'The email address of the user whose access to revoke.',
      required: true,
    }),
    role: Property.StaticDropdown({
      displayName: 'Role',
      description: 'The role to remove from the user. The grant is matched by email and role.',
      required: true,
      options: {
        options: [
          { label: 'Organizer', value: 'organizer' },
          { label: 'File Organizer', value: 'fileOrganizer' },
          { label: 'Writer', value: 'writer' },
          { label: 'Commenter', value: 'commenter' },
          { label: 'Reader', value: 'reader' },
        ],
      },
    }),
  },
  async run(context) {
    const { file_id, user_email, role } = context.propsValue;
    const authClient = await createGoogleClient(context.auth);

    return drivePermissions.removeRole({
      drive: googleDrive({ version: 'v3', auth: authClient }),
      fileId: file_id,
      email: user_email,
      role,
    });
  },
});
