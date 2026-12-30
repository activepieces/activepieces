import { Property, createAction } from '@activepieces/pieces-framework';
import { googleDriveAuth, createGoogleClient } from '../auth';
import { drive as googleDrive } from '@googleapis/drive';
import { downloadFileFromDrive } from '../common/get-file-content';
import { driveSetPublicAccessOutputSchema } from '../output-schemas';

export const driveSetPublicAccess = createAction({
  auth: googleDriveAuth,
  name: 'drive_set_public_access',
  classification: 'WRITE',
  displayName: 'Set Public Access',
  description: 'Make a Drive file or folder accessible to anyone with the link.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Makes a file or folder accessible to anyone with the link at the chosen role and returns its Google Drive links. downloadUrl is a copy stored in Activepieces; if the copy fails it is null and downloadError says why. Use to publish a resource publicly; to share with a named person instead use drive_share_file. Each call adds a new anyone-with-link permission.',
    idempotent: false,
  },
  outputSchema: driveSetPublicAccessOutputSchema,
  props: {
    file_id: Property.ShortText({
      displayName: 'File or Folder ID',
      description:
        'The ID of the file or folder to make public. Resolve it via drive_search_files or drive_get_file.',
      required: true,
    }),
    role: Property.StaticDropdown({
      displayName: 'Role',
      description: 'The role to assign for public access.',
      options: {
        options: [
          { label: 'Reader', value: 'reader' },
          { label: 'Commenter', value: 'commenter' },
          { label: 'Editor', value: 'writer' },
        ],
      },
      defaultValue: 'reader',
      required: true,
    }),
  },
  async run(context) {
    const authClient = await createGoogleClient(context.auth);

    const fileId = context.propsValue.file_id;
    const role = context.propsValue.role;

    const drive = googleDrive({ version: 'v3', auth: authClient });
    const permission = {
      role,
      type: 'anyone',
    };
    const res = await drive.permissions.create({
      fileId: fileId,
      requestBody: permission,
      supportsAllDrives: true,
      fields: 'kind,id,type,role,allowFileDiscovery,permissionDetails',
    });

    const file = await drive.files.get({
      fileId: fileId,
      fields: 'name,mimeType,webContentLink,webViewLink',
      supportsAllDrives: true,
    });

    const shared = {
      ...res.data,
      webViewLink: file.data.webViewLink,
      webContentLink: file.data.webContentLink,
    };

    if (file.data.mimeType === 'application/vnd.google-apps.folder') {
      return { ...shared, downloadUrl: null };
    }

    try {
      const downloadUrl = await downloadFileFromDrive({
        auth: context.auth,
        files: context.files,
        fileId,
        fileName: file.data.name ?? undefined,
      });
      return { ...shared, downloadUrl };
    } catch (error) {
      return {
        ...shared,
        downloadUrl: null,
        downloadError: error instanceof Error ? error.message : String(error),
      };
    }
  },
});
