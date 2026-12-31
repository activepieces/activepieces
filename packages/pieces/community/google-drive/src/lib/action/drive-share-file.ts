import { Property, createAction } from '@activepieces/pieces-framework';
import { googleDriveAuth, createGoogleClient } from '../auth';
import { drive as googleDrive } from '@googleapis/drive';
import { drivePermissions } from '../common/permissions';
import { driveShareFileOutputSchema } from '../output-schemas';

export const driveShareFile = createAction({
  auth: googleDriveAuth,
  name: 'drive_share_file',
  classification: 'WRITE',
  displayName: 'Share File with User',
  description: 'Grant a role on a Drive file or folder to a user by email.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Grants a role to a user (by email) on a file or folder, optionally emailing them. If the item is shared but the email cannot be sent, the step succeeds with a note. Use to share with a specific person; to share with anyone-with-the-link use drive_set_public_access, and to change an existing collaborator\'s role use drive_update_permission. Each call creates a new permission grant.',
    idempotent: false,
  },
  outputSchema: driveShareFileOutputSchema,
  props: {
    file_id: Property.ShortText({
      displayName: 'File or Folder ID',
      description:
        'The ID of the file or folder to share. Resolve it via drive_search_files or drive_get_file.',
      required: true,
    }),
    user_email: Property.ShortText({
      displayName: 'User Email',
      description: 'The email address of the user to grant access to.',
      required: true,
    }),
    role: Property.StaticDropdown({
      displayName: 'Role',
      description:
        'The role to grant to the user. See https://developers.google.com/drive/api/guides/ref-roles',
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
    send_invitation_email: Property.Checkbox({
      displayName: 'Send Invitation Email',
      description: 'Send an email to the user to notify them of the new permission.',
      required: true,
    }),
  },
  async run(context) {
    const { file_id, user_email, role, send_invitation_email } = context.propsValue;

    const authClient = await createGoogleClient(context.auth);

    const drive = googleDrive({ version: 'v3', auth: authClient });

    return drivePermissions.shareWithUser({
      drive,
      fileId: file_id,
      email: user_email,
      role,
      sendNotificationEmail: send_invitation_email,
    });
  },
});
