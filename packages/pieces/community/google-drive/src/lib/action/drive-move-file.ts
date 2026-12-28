import { googleDriveAuth, createGoogleClient } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { drive as googleDrive } from '@googleapis/drive';
import { driveDestination } from '../common/destination';
import { driveMoveFileOutputSchema } from '../output-schemas';

export const driveMoveFile = createAction({
  auth: googleDriveAuth,
  name: 'drive_move_file',
  classification: 'WRITE',
  displayName: 'Move File',
  description: 'Move a Drive file from its current folder(s) to a target folder.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Relocates a file to a target folder, detaching it from its current parents and attaching the new one. Use to reorganize a file by ID; to copy instead of move use drive_copy_file, and to rename without moving use drive_update_file_metadata. Safe to retry — repeating leaves the file in the same destination.',
    idempotent: true,
  },
  outputSchema: driveMoveFileOutputSchema,
  props: {
    file_id: Property.ShortText({
      displayName: 'File ID',
      description:
        'The ID of the file to move. Resolve it via drive_search_files or drive_get_file.',
      required: true,
    }),
    folder_id: Property.ShortText({
      displayName: 'Destination Folder ID',
      description:
        'From drive_search_files. Use "root" for My Drive.',
      required: true,
    }),
  },
  async run(context) {
    const fileId = context.propsValue.file_id;
    const folderId = driveDestination.requireFolder({
      folderId: context.propsValue.folder_id,
      label: 'Destination Folder ID',
    });

    const authClient = await createGoogleClient(context.auth);

    const drive = googleDrive({ version: 'v3', auth: authClient });
    await driveDestination.assertUsable({
      drive,
      folderId,
    });

    const file = await drive.files.get({
      fileId,
      supportsAllDrives: true,
      fields: 'id,parents',
    });

    const response = await drive.files.update({
      fileId: fileId,
      fields: '*',
      removeParents: file.data.parents?.join(','),
      addParents: folderId,
      supportsAllDrives: true,
    });

    return response.data;
  },
});
