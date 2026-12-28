import { StaticPropsValue } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { googleDriveListFiles } from '../src/lib/action/list-files.action';
import { driveListFiles } from '../src/lib/action/drive-list-files';
import { driveExportFolderAsZip } from '../src/lib/action/drive-export-folder-as-zip';
import { newFile } from '../src/lib/triggers/new-file';
import { newFolder } from '../src/lib/triggers/new-folder';
import { newOrUpdatedFile } from '../src/lib/triggers/new-or-updated-file';
import { driveListFilesOutputSchema, listFilesActionOutputSchema } from '../src/lib/output-schemas';
import { driveTestContext } from './drive-test-context';
import { fakeDrive } from './fake-drive';

vi.mock('../src/lib/auth', async (importOriginal) => {
  const { fakeDrive: drive } = await import('./fake-drive');
  return drive.patchAuth(await importOriginal());
});

const FOLDER = 'application/vnd.google-apps.folder';

beforeEach(() => {
  fakeDrive.reset();
  fakeDrive.addFile({ id: 'shared-folder', mimeType: FOLDER, driveId: 'sd-1' });
  fakeDrive.addFile({ id: 'shared-file', parents: ['shared-folder'], driveId: 'sd-1' });
  fakeDrive.addFile({ id: 'shared-subfolder', mimeType: FOLDER, parents: ['shared-folder'], driveId: 'sd-1' });
  fakeDrive.addFile({ id: 'my-folder', mimeType: FOLDER });
  fakeDrive.addFile({ id: 'small', name: 'small.pdf', parents: ['my-folder'] });
  fakeDrive.addFile({ id: 'form', name: 'Signup', mimeType: 'application/vnd.google-apps.form', parents: ['my-folder'] });
  fakeDrive.addFile({ id: 'big', name: 'big.mp4', mimeType: 'video/mp4', bytes: 'x'.repeat(50), parents: ['my-folder'] });
});
afterEach(() => vi.unstubAllGlobals());

const human = (props: Listing) =>
  googleDriveListFiles.run(driveTestContext.actionContext({ action: googleDriveListFiles, propsValue: { folderId: props.folder, depthLevel: 1, downloadFiles: props.download ?? false, include_team_drives: false, includeTrashed: false }, files: fakeDrive.files }));
const ai = (props: Listing) =>
  driveListFiles.run(driveTestContext.actionContext({ action: driveListFiles, propsValue: { folder_id: props.folder, depth_level: 1, download_files: props.download ?? false, include_team_drives: false, include_trashed: false }, files: fakeDrive.files }));

const listedFiles = (value: unknown): Record<string, unknown>[] => {
  const { files } = driveTestContext.listFilesResult(value);
  return Array.isArray(files) ? files : [];
};

const outcomeOf = (run: Promise<unknown>) => run.then((value) => `returned ${JSON.stringify(value)}`, (error: unknown) => String(error));

describe('PIE-2109 a shared drive folder with Include Team Drives off', () => {
  it.each([
    { step: 'List Files', run: human },
    { step: 'List Folder Contents (AI)', run: ai },
  ])('$step lists the files in it', async ({ run }) => {
    expect(listedFiles(await run({ folder: 'shared-folder' })).map((file) => file['id'])).toContain('shared-file');
  });

  it('Export Folder as Zip puts the files in the zip', async () => {
    const propsValue = { folderId: 'shared-folder', includeTeamDrives: false, googleDocsFormat: 'docx', googleSheetsFormat: 'xlsx', googleSlidesFormat: 'pptx', duplicatePathWarning: undefined, outputFileName: 'export.zip', usePassword: false, passwordOptions: {} };
    await fakeDrive.step({ action: driveExportFolderAsZip, propsValue })();
    expect(fakeDrive.state.written.find(({ fileName }) => fileName === 'export.zip')?.text).toContain('shared-file');
  });

  it('New File does not stay silent: Test and enable name the checkbox', async () => {
    const trigger = driveTestContext.asPolling(newFile);
    const context = () => driveTestContext.triggerContext({ trigger, propsValue: { parentFolder: 'shared-folder', include_team_drives: false, include_file_content: false }, store: driveTestContext.memoryStore() });
    expect(await outcomeOf(trigger.test(context()))).toContain('Include Team Drives');
    expect(await outcomeOf(trigger.onEnable(context()))).toContain('Include Team Drives');
  });

  it('New Folder does not stay silent: Test and enable name the checkbox', async () => {
    const trigger = driveTestContext.asPolling(newFolder);
    const context = () => driveTestContext.triggerContext({ trigger, propsValue: { parentFolder: 'shared-folder', include_team_drives: false }, store: driveTestContext.memoryStore() });
    expect(await outcomeOf(trigger.test(context()))).toContain('Include Team Drives');
    expect(await outcomeOf(trigger.onEnable(context()))).toContain('Include Team Drives');
  });

  it('New or Updated File does not stay silent: Test and enable name the checkbox', async () => {
    const trigger = driveTestContext.asPolling(newOrUpdatedFile);
    const propsValue: StaticPropsValue<typeof trigger.props> = { behaviourNote: undefined, parentFolder: 'shared-folder', include_team_drives: false, include_file_content: false, file_types: [] };
    const context = () => driveTestContext.triggerContext({ trigger, propsValue, store: driveTestContext.memoryStore() });
    expect(await outcomeOf(trigger.test(context()))).toContain('Include Team Drives');
    expect(await outcomeOf(trigger.onEnable(context()))).toContain('Include Team Drives');
  });
});

describe('PIE-2089 a failed download is reported on its file', () => {
  it.each([
    { step: 'List Files', run: human, schema: listFilesActionOutputSchema },
    { step: 'List Folder Contents (AI)', run: ai, schema: driveListFilesOutputSchema },
  ])('$step', async ({ run, schema }) => {
    fakeDrive.state.writeLimitBytes = 20;
    const byId = new Map(listedFiles(await run({ folder: 'my-folder', download: true })).map((file) => [file['id'], file]));
    expect(byId.get('small')).toMatchObject({ downloadedFile: expect.any(String) });
    expect(byId.get('small')).not.toHaveProperty('downloadError');
    expect(byId.get('form')).toMatchObject({ downloadError: expect.any(String) });
    expect(byId.get('big')).toMatchObject({ downloadError: expect.stringContaining('maximum supported size') });
    expect(JSON.stringify(schema)).toContain('downloadError');
  });
});

type Listing = { folder: string; download?: boolean };
