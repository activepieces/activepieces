import { Property, createAction } from '@activepieces/pieces-framework';
import { googleDriveAuth, createGoogleClient } from '../auth';
import { drive as googleDrive } from '@googleapis/drive';
import { downloadFileFromDrive } from '../common/get-file-content';
import { setPublicAccessActionOutputSchema } from '../output-schemas';

export const setPublicAccess = createAction({
  auth: googleDriveAuth,
  name: 'set_public_access',
  classification: 'WRITE',
  description: 'Let anyone with the link open a file or folder.',
  audience: 'human',
  aiMetadata: { description: 'Makes a Drive file or folder accessible to anyone with the link at the chosen role (reader, commenter, or writer) and returns its Google Drive links. downloadUrl is a copy stored in Activepieces; if the copy fails it is null and downloadError says why. Use to publish a resource publicly. Requires the file/folder ID. Not idempotent: each call adds a new anyone-with-link permission.', idempotent: false },
  displayName: 'Set Public Access',
  props: {
    fileId: Property.ShortText({
      displayName: 'File or Folder ID',
      description: "The ID from the item's Drive URL or an earlier step.",
      required: true,
      placeholder: '1dpv4-sKJfKRwI9qx1vWqQhEGEn3EpbI5',
    }),
    role: Property.StaticDropdown({
      displayName: 'Role',
      description: 'What anyone with the link can do.',
      display: 'cards',
      options: {
        options: [
          { label: 'Viewer', value: 'reader', description: 'Read only', icon: 'file' },
          { label: 'Commenter', value: 'commenter', description: 'Read and comment', icon: 'reply' },
          { label: 'Editor', value: 'writer', description: 'Read and edit', icon: 'type' },
        ],
      },
      defaultValue: 'reader',
      required: true,
    }),
  },
  outputSchema: setPublicAccessActionOutputSchema,
  async run(context) {
    const authClient = await createGoogleClient(context.auth);

    const fileId = context.propsValue.fileId;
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
      fields: 'kind,id,type,role,allowFileDiscovery',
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
