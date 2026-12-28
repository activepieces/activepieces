import { InputPropertyMap, OutputSchema, StaticPropsValue } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { googleDriveGetResourceById } from '../src/lib/action/get-file-by-id';
import { driveGetFile } from '../src/lib/action/drive-get-file';
import { driveListFiles } from '../src/lib/action/drive-list-files';
import { driveCreateFileFromText } from '../src/lib/action/drive-create-file-from-text';
import { driveCreateFolder } from '../src/lib/action/drive-create-folder';
import { driveUploadFile } from '../src/lib/action/drive-upload-file';
import { driveCopyFile } from '../src/lib/action/drive-copy-file';
import { driveReplaceFileContent } from '../src/lib/action/drive-replace-file-content';
import { driveUpdateFileMetadata } from '../src/lib/action/drive-update-file-metadata';
import { driveTrashFile } from '../src/lib/action/drive-trash-file';
import { driveUntrashFile } from '../src/lib/action/drive-untrash-file';
import { driveSaveFileAsPdf } from '../src/lib/action/drive-save-file-as-pdf';
import { driveShareFile } from '../src/lib/action/drive-share-file';
import { driveUpdatePermission } from '../src/lib/action/drive-update-permission';
import { driveTestContext } from './drive-test-context';
import { fakeDrive } from './fake-drive';

vi.mock('../src/lib/auth', async (importOriginal) => {
  const { fakeDrive: drive } = await import('./fake-drive');
  return drive.patchAuth(await importOriginal());
});

beforeEach(() => {
  fakeDrive.reset();
  fakeDrive.addFile({ id: 'pdf', description: 'text' });
  fakeDrive.addFile({ id: 'folder', mimeType: 'application/vnd.google-apps.folder' });
  fakeDrive.addFile({ id: 'doc', mimeType: 'application/vnd.google-apps.document' });
});
afterEach(() => vi.unstubAllGlobals());

function step<Props extends InputPropertyMap>({ action, propsValue }: { action: SchemaAction<Props>; propsValue: StaticPropsValue<Props> }) {
  const schema = action.outputSchema;
  if (!schema) throw new Error(`${action.displayName} has no output schema`);
  return {
    name: action.displayName,
    schema,
    keys: schema.fields.map((field) => field.key),
    run: fakeDrive.step({ action, propsValue }),
  };
}

const upload = { filename: 'a.pdf', extension: 'pdf', base64: Buffer.from('a').toString('base64'), data: Buffer.from('a') };

describe('PIE-2061 Get File Information', () => {
  it('returns the folder, links, size, dates and owner, and lists them in the data picker', async () => {
    const { run, keys } = step({ action: googleDriveGetResourceById, propsValue: { id: 'pdf', include_team_drives: false } });
    const wanted = ['parents', 'webViewLink', 'webContentLink', 'size', 'createdTime', 'modifiedTime', 'owners'];
    expect(Object.keys(Object(await run()))).toEqual(expect.arrayContaining(['kind', 'id', 'name', 'mimeType', ...wanted]));
    expect(keys).toEqual(expect.arrayContaining(wanted));
  });

  it('AI version returns every field it declares', async () => {
    const { run, keys } = step({ action: driveGetFile, propsValue: { file_id: 'pdf' } });
    expect(Object.keys(Object(await run()))).toEqual(expect.arrayContaining(keys));
  });
});

describe('PIE-2065 AI steps return every field they declare', () => {
  it.each([
    step({ action: driveCreateFileFromText, propsValue: { file_name: 'a.txt', text: 'hi', content_type: 'text/csv', parent_folder_id: undefined } }),
    step({ action: driveCreateFolder, propsValue: { folder_name: 'Invoices', parent_folder_id: undefined } }),
    step({ action: driveUploadFile, propsValue: { file_name: 'a.pdf', file: upload, parent_folder_id: undefined } }),
    step({ action: driveCopyFile, propsValue: { file_id: 'pdf', name: 'copy', folder_id: 'folder', convert_to: undefined } }),
    step({ action: driveReplaceFileContent, propsValue: { file_id: 'pdf', file: upload, mime_type: undefined } }),
    step({ action: driveUpdateFileMetadata, propsValue: { file_id: 'pdf', name: 'new', description: 'text', starred: undefined } }),
    step({ action: driveTrashFile, propsValue: { file_id: 'pdf' } }),
    step({ action: driveUntrashFile, propsValue: { file_id: 'pdf' } }),
    step({ action: driveSaveFileAsPdf, propsValue: { document_id: 'doc', folder_id: 'folder', name: 'doc' } }),
  ])('$name', async ({ run, keys }) => {
    expect(Object.keys(Object(await run()))).toEqual(expect.arrayContaining(keys));
  });

  it('List Folder Contents', async () => {
    fakeDrive.addFile({ id: 'child', parents: ['folder'] });
    const { run, schema } = step({ action: driveListFiles, propsValue: { folder_id: 'folder', depth_level: 1, download_files: false, include_team_drives: false, include_trashed: false } });
    const listed = driveTestContext.listFilesResult(await run()).files;
    const items: { key: string }[] = Object(schema.fields.find((field) => field.key === 'files')).listItems;
    const declared = items.map(({ key }) => key).filter((key) => !['downloadedFile', 'downloadError'].includes(key));
    expect(Object.keys(Array.isArray(listed) ? listed[0] : {})).toEqual(expect.arrayContaining(declared));
  });
});

describe('Same class, not in a ticket: permission steps', () => {
  it('Share File with User returns the email and name it declares', async () => {
    const { run } = step({ action: driveShareFile, propsValue: { file_id: 'pdf', user_email: 'jane.doe@example.com', role: 'reader', send_invitation_email: false } });
    expect(await run()).toMatchObject({ emailAddress: 'jane.doe@example.com', displayName: 'Jane Doe' });
  });

  it('Update Permission Role declares its fields where the step returns them', async () => {
    fakeDrive.state.permissions.set('pdf', [{ id: 'perm-1', type: 'user', role: 'reader', emailAddress: 'jane.doe@example.com' }]);
    const { run, schema } = step({ action: driveUpdatePermission, propsValue: { file_id: 'pdf', user_email: 'jane.doe@example.com', new_role: 'writer' } });
    const result = Object(await run());
    const roots = schema.fields.map((field) => String(Object(field).value ?? field.key).split('.')[0]);
    expect(roots.filter((root) => !(root in result))).toEqual([]);
  });
});

type SchemaAction<Props extends InputPropertyMap> = Parameters<typeof fakeDrive.step<Props>>[0]['action'] & { displayName: string; outputSchema?: OutputSchema };
