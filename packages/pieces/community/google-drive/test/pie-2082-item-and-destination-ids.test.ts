import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { googleDriveUploadFile } from '../src/lib/action/upload-file';
import { googleDriveCreateNewTextFile } from '../src/lib/action/create-new-text-file';
import { googleDriveCreateNewFolder } from '../src/lib/action/create-new-folder';
import { moveFileAction } from '../src/lib/action/move-file';
import { duplicateFileAction } from '../src/lib/action/duplicate-file.action';
import { googleDriveGetResourceById } from '../src/lib/action/get-file-by-id';
import { googleDriveTrashFile } from '../src/lib/action/send-to-trash';
import { googleDriveDeleteFile } from '../src/lib/action/delete-file';
import { saveFileAsPdf } from '../src/lib/action/save-file-as-pdf.action';
import { addPermission } from '../src/lib/action/add-permission.action';
import { driveCreateFolder } from '../src/lib/action/drive-create-folder';
import { driveCreateFileFromText } from '../src/lib/action/drive-create-file-from-text';
import { driveUploadFile } from '../src/lib/action/drive-upload-file';
import { driveUploadFromUrl } from '../src/lib/action/drive-upload-from-url';
import { driveCopyFile } from '../src/lib/action/drive-copy-file';
import { driveMoveFile } from '../src/lib/action/drive-move-file';
import { driveSaveFileAsPdf } from '../src/lib/action/drive-save-file-as-pdf';
import { driveTestContext } from './drive-test-context';
import { fakeDrive } from './fake-drive';

vi.mock('../src/lib/auth', async (importOriginal) => {
  const { fakeDrive: drive } = await import('./fake-drive');
  return drive.patchAuth(await importOriginal());
});

const FOLDER = 'application/vnd.google-apps.folder';
const DOC = 'application/vnd.google-apps.document';

beforeEach(() => {
  fakeDrive.reset();
  fakeDrive.addFile({ id: 'my-folder', mimeType: FOLDER });
  fakeDrive.addFile({ id: 'my-file', parents: ['my-folder'] });
  fakeDrive.addFile({ id: 'my-doc', mimeType: DOC });
  fakeDrive.addFile({ id: 'binned-folder', mimeType: FOLDER, trashed: true });
  fakeDrive.addFile({ id: 'shared-folder', mimeType: FOLDER, driveId: 'sd-1' });
  fakeDrive.addFile({ id: 'shared-file', driveId: 'sd-1' });
  fakeDrive.addFile({ id: 'shared-doc', mimeType: DOC, driveId: 'sd-1' });
});
afterEach(() => vi.unstubAllGlobals());

const upload = { filename: 'a.pdf', extension: 'pdf', base64: Buffer.from('a').toString('base64'), data: Buffer.from('a') };

describe('PIE-2082 a shared drive ID works with Include Team Drives off', () => {
  it.each([
    { step: 'Upload File', run: fakeDrive.step({ action: googleDriveUploadFile, propsValue: { fileName: 'a.pdf', file: upload, parentFolder: 'shared-folder', include_team_drives: false } }) },
    { step: 'Create File from Text', run: fakeDrive.step({ action: googleDriveCreateNewTextFile, propsValue: { fileName: 'a.txt', text: 'hi', fileType: 'text/plain', parentFolder: 'shared-folder', include_team_drives: false } }) },
    { step: 'Create Folder', run: fakeDrive.step({ action: googleDriveCreateNewFolder, propsValue: { folderName: 'New', parentFolder: 'shared-folder', include_team_drives: false } }) },
    { step: 'Move File', run: fakeDrive.step({ action: moveFileAction, propsValue: { fileId: 'shared-file', folderId: 'shared-folder', include_team_drives: false } }) },
    { step: 'Duplicate File', run: fakeDrive.step({ action: duplicateFileAction, propsValue: { fileId: 'shared-file', name: 'copy', folderId: 'shared-folder', mimeType: undefined, include_team_drives: false } }) },
    { step: 'Get File Information', run: fakeDrive.step({ action: googleDriveGetResourceById, propsValue: { id: 'shared-file', include_team_drives: false } }) },
    { step: 'Move File to Trash', run: fakeDrive.step({ action: googleDriveTrashFile, propsValue: { fileId: 'shared-file', include_team_drives: false } }) },
    { step: 'Delete File', run: fakeDrive.step({ action: googleDriveDeleteFile, propsValue: { fileId: 'shared-file', include_team_drives: false } }) },
    { step: 'Save Document as PDF', run: fakeDrive.step({ action: saveFileAsPdf, propsValue: { documentId: 'shared-doc', folderId: 'shared-folder', name: 'pdf', include_team_drives: false } }) },
    { step: 'Share File or Folder', run: fakeDrive.step({ action: addPermission, propsValue: { fileId: 'shared-file', user_email: 'jane.doe@example.com', permission_name: 'reader', send_invitation_email: false, include_team_drives: false } }) },
  ])('$step', async ({ run }) => {
    const outcome = await run().then(() => 'worked', (error: unknown) => String(error));
    expect(outcome).toBe('worked');
  });
});

describe('PIE-2118 (pair) a destination folder in the bin stops the step', () => {
  it.each([
    { step: 'Upload File', run: fakeDrive.step({ action: googleDriveUploadFile, propsValue: { fileName: 'a.pdf', file: upload, parentFolder: 'binned-folder', include_team_drives: false } }) },
    { step: 'Create File from Text', run: fakeDrive.step({ action: googleDriveCreateNewTextFile, propsValue: { fileName: 'a.txt', text: 'hi', fileType: 'text/plain', parentFolder: 'binned-folder', include_team_drives: false } }) },
    { step: 'Create Folder', run: fakeDrive.step({ action: googleDriveCreateNewFolder, propsValue: { folderName: 'New', parentFolder: 'binned-folder', include_team_drives: false } }) },
    { step: 'Move File', run: fakeDrive.step({ action: moveFileAction, propsValue: { fileId: 'my-file', folderId: 'binned-folder', include_team_drives: false } }) },
    { step: 'Duplicate File', run: fakeDrive.step({ action: duplicateFileAction, propsValue: { fileId: 'my-file', name: 'copy', folderId: 'binned-folder', mimeType: undefined, include_team_drives: false } }) },
    { step: 'Save Document as PDF', run: fakeDrive.step({ action: saveFileAsPdf, propsValue: { documentId: 'my-doc', name: 'pdf', folderId: 'binned-folder', include_team_drives: false } }) },
    { step: 'Create Folder (AI)', run: fakeDrive.step({ action: driveCreateFolder, propsValue: { folder_name: 'New', parent_folder_id: 'binned-folder' } }) },
    { step: 'Create File from Text (AI)', run: fakeDrive.step({ action: driveCreateFileFromText, propsValue: { file_name: 'a.txt', text: 'hi', content_type: 'text/csv', parent_folder_id: 'binned-folder' } }) },
    { step: 'Upload File (AI)', run: fakeDrive.step({ action: driveUploadFile, propsValue: { file_name: 'a.pdf', file: upload, parent_folder_id: 'binned-folder' } }) },
    { step: 'Upload File from URL (AI)', run: fakeDrive.step({ action: driveUploadFromUrl, propsValue: { source_url: 'https://www.googleapis.com/drive/v3/files/my-file?alt=media', file_name: 'a.pdf', mime_type: undefined, parent_folder_id: 'binned-folder' } }) },
    { step: 'Copy File (AI)', run: fakeDrive.step({ action: driveCopyFile, propsValue: { file_id: 'my-file', name: 'copy', folder_id: 'binned-folder', convert_to: undefined } }) },
    { step: 'Move File (AI)', run: fakeDrive.step({ action: driveMoveFile, propsValue: { file_id: 'my-file', folder_id: 'binned-folder' } }) },
    { step: 'Save File as PDF (AI)', run: fakeDrive.step({ action: driveSaveFileAsPdf, propsValue: { document_id: 'my-doc', name: 'pdf', folder_id: 'binned-folder' } }) },
  ])('$step', async ({ run }) => {
    const before = fakeDrive.state.files.size;
    await expect(run()).rejects.toThrow(/in the (bin|trash)/i);
    expect(fakeDrive.state.files.size).toBe(before);
    expect(fakeDrive.state.files.get('my-file')?.parents).toEqual(['my-folder']);
  });
});

describe('Move File without a destination', () => {
  it.each([undefined, null, '', '  '])('PIE-2102 stops and leaves the file where it is (%j)', async (folderId) => {
    const context = driveTestContext.actionContext({ action: moveFileAction, propsValue: { fileId: 'my-file', folderId: '', include_team_drives: false } });
    Object.assign(context.propsValue, { folderId });
    const outcome = await moveFileAction.run(context).then(() => 'worked', (error: unknown) => String(error));
    expect(fakeDrive.state.files.get('my-file')?.parents).toEqual(['my-folder']);
    expect(outcome).toContain('Destination Folder');
  });

  it('PIE-2102 the form marks Destination Folder as required', () => {
    expect(moveFileAction.props.folderId.required).toBe(true);
  });

  it('PIE-2106 the AI step says to use "root", and does not say to leave the required field empty', () => {
    const { description, required } = driveMoveFile.props.folder_id;
    expect(required).toBe(true);
    expect(description).not.toMatch(/leave empty/i);
    expect(description).toContain('"root"');
  });
});
