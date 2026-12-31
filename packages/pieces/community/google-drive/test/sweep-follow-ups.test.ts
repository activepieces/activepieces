import { StaticPropsValue } from '@activepieces/pieces-framework';
import { drive as googleDrive } from '@googleapis/drive';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addPermission } from '../src/lib/action/add-permission.action';
import { driveExportFolderAsZip } from '../src/lib/action/drive-export-folder-as-zip';
import { driveListFiles } from '../src/lib/action/drive-list-files';
import { googleDriveListFiles } from '../src/lib/action/list-files.action';
import { driveMoveFile } from '../src/lib/action/drive-move-file';
import { driveCreateFolder } from '../src/lib/action/drive-create-folder';
import { driveShareFile } from '../src/lib/action/drive-share-file';
import { driveSearchFiles } from '../src/lib/action/drive-search-files';
import { googleDriveSearchFolder } from '../src/lib/action/search-folder-or-file.action';
import { driveRemovePermission } from '../src/lib/action/drive-remove-permission';
import { driveGetAbout } from '../src/lib/action/drive-get-about';
import { driveGetFile } from '../src/lib/action/drive-get-file';
import { driveListPermissions } from '../src/lib/action/drive-list-permissions';
import { driveSetPublicAccess } from '../src/lib/action/drive-set-public-access';
import { readFile } from '../src/lib/action/read-file';
import { createGoogleClient } from '../src/lib/auth';
import { common } from '../src/lib/common';
import { driveDestination } from '../src/lib/common/destination';
import { fileNaming } from '../src/lib/common/file-name';
import { buildDriveSearchQuery } from '../src/lib/common/search-query';
import { updatePermissionsActionOutputSchema } from '../src/lib/output-schemas';
import { newFile } from '../src/lib/triggers/new-file';
import { newFolder } from '../src/lib/triggers/new-folder';
import { newOrUpdatedFile } from '../src/lib/triggers/new-or-updated-file';
import { driveTestContext } from './drive-test-context';
import { fakeDrive } from './fake-drive';

vi.mock('../src/lib/auth', async (importOriginal) => {
  const { fakeDrive: drive } = await import('./fake-drive');
  return drive.patchAuth(await importOriginal());
});

const FOLDER = 'application/vnd.google-apps.folder';
const SHORTCUT = 'application/vnd.google-apps.shortcut';
const START = Date.parse('2026-11-01T08:30:00.000Z');
const EMAIL = 'jane.doe@example.com';
const files = driveTestContext.asPolling(newFile);
const changes = driveTestContext.asPolling(newOrUpdatedFile);
const folders = driveTestContext.asPolling(newFolder);
const idsOf = (items: unknown[]) => driveTestContext.driveEvents(items).map(({ id }) => id).sort();

beforeEach(() => fakeDrive.reset());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const PASSING = [
  { status: 429, reason: 'rateLimitExceeded', message: 'Too many requests' },
  { status: 403, reason: 'userRateLimitExceeded', message: 'User Rate Limit Exceeded' },
  { status: 403, reason: 'rateLimitExceeded', message: 'Rate Limit Exceeded' },
  { status: 403, reason: 'dailyLimitExceeded', message: 'Daily Limit Exceeded' },
  { status: 503, reason: 'backendError', message: 'Backend Error' },
];
const NO_ACCESS = [
  { status: 403, reason: 'insufficientFilePermissions', message: 'No permission' },
  { status: 403, reason: 'teamDriveMembershipRequired', message: 'Membership required' },
  { status: 404, reason: 'notFound', message: 'File not found: far.' },
];
const SIGNED_OUT = { status: 401, reason: 'authError', message: 'Invalid Credentials' };

function setTime(minutes: number): void {
  vi.setSystemTime(START + minutes * 60_000);
}

function addNow({ id, mimeType, parents = ['my-root'], driveId }: { id: string; mimeType?: string; parents?: string[]; driveId?: string }): void {
  const time = new Date(Date.now() - 1_000).toISOString();
  fakeDrive.addFile({ id, mimeType, parents, driveId, createdTime: time, modifiedTime: time });
}

function breakFolderLookups(): void {
  const handle = fakeDrive.state.files.get.bind(fakeDrive.state.files);
  vi.spyOn(fakeDrive.state.files, 'get').mockImplementation((id) => {
    if (id === 'offline') throw new Error('socket hang up');
    return handle(id);
  });
}

function failFolderLookups(): void {
  const handle = fakeDrive.state.files.get.bind(fakeDrive.state.files);
  vi.spyOn(fakeDrive.state.files, 'get').mockImplementation((id) => (id === 'lost' ? undefined : handle(id)));
}

describe('several polls over one kept store', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    setTime(0);
    addNow({ id: 'old' });
    addNow({ id: 'old-gif', mimeType: 'image/gif' });
  });

  it('PIE-2113 New File sends an upload once and never a shortcut, also across a republish', async () => {
    const store = driveTestContext.memoryStore();
    const context = (isRepublish = false) =>
      driveTestContext.triggerContext({ trigger: files, propsValue: { parentFolder: undefined, include_team_drives: false, include_file_content: false }, store, isRepublish });
    await files.onEnable(context());
    setTime(1);
    expect(await files.run(context())).toEqual([]);
    setTime(2);
    addNow({ id: 'upload' });
    addNow({ id: 'shortcut', mimeType: SHORTCUT });
    expect(idsOf(await files.run(context()))).toEqual(['upload']);
    setTime(3);
    expect(await files.run(context())).toEqual([]);
    addNow({ id: 'between' });
    await files.onDisable(context(true));
    await files.onEnable(context(true));
    setTime(4);
    expect(idsOf(await files.run(context()))).toEqual(['between']);
    expect(await files.run(context())).toEqual([]);
  });

  it('PIE-2127 New or Updated File with comma types sends each match once, also across a republish', async () => {
    const store = driveTestContext.memoryStore();
    const propsValue: StaticPropsValue<typeof changes.props> = { behaviourNote: undefined, parentFolder: undefined, include_team_drives: false, include_file_content: false, file_types: ['image/gif, image/webp'] };
    const context = (isRepublish = false) => driveTestContext.triggerContext({ trigger: changes, propsValue, store, isRepublish });
    await changes.onEnable(context());
    setTime(1);
    expect(await changes.run(context())).toEqual([]);
    setTime(2);
    addNow({ id: 'webp', mimeType: 'image/webp' });
    addNow({ id: 'pdf' });
    expect(idsOf(await changes.run(context()))).toEqual(['webp']);
    setTime(3);
    expect(await changes.run(context())).toEqual([]);
    await changes.onDisable(context(true));
    await changes.onEnable(context(true));
    setTime(4);
    expect(await changes.run(context())).toEqual([]);
  });

  it('New Folder sends a folder once and never a file, also across a republish', async () => {
    const store = driveTestContext.memoryStore();
    const context = (isRepublish = false) =>
      driveTestContext.triggerContext({ trigger: folders, propsValue: { parentFolder: undefined, include_team_drives: false }, store, isRepublish });
    addNow({ id: 'old-folder', mimeType: FOLDER });
    await folders.onEnable(context());
    setTime(1);
    expect(await folders.run(context())).toEqual([]);
    setTime(2);
    addNow({ id: 'new-folder', mimeType: FOLDER });
    addNow({ id: 'file' });
    expect(idsOf(await folders.run(context()))).toEqual(['new-folder']);
    setTime(3);
    expect(await folders.run(context())).toEqual([]);
    addNow({ id: 'between', mimeType: FOLDER });
    await folders.onDisable(context(true));
    await folders.onEnable(context(true));
    setTime(4);
    expect(idsOf(await folders.run(context()))).toEqual(['between']);
    setTime(5);
    expect(await folders.run(context())).toEqual([]);
  });

  it('PIE-2109 New File on a shared drive folder sends each file of that folder once, also across a republish', async () => {
    fakeDrive.addFile({ id: 'shared', mimeType: FOLDER, driveId: 'sd-1' });
    const store = driveTestContext.memoryStore();
    const context = (isRepublish = false) =>
      driveTestContext.triggerContext({ trigger: files, propsValue: { parentFolder: 'shared', include_team_drives: true, include_file_content: false }, store, isRepublish });
    addNow({ id: 'old-shared', parents: ['shared'], driveId: 'sd-1' });
    await files.onEnable(context());
    setTime(1);
    expect(await files.run(context())).toEqual([]);
    setTime(2);
    addNow({ id: 'new-shared', parents: ['shared'], driveId: 'sd-1' });
    addNow({ id: 'elsewhere', parents: ['other'], driveId: 'sd-1' });
    expect(idsOf(await files.run(context()))).toEqual(['new-shared']);
    setTime(3);
    expect(await files.run(context())).toEqual([]);
    addNow({ id: 'between', parents: ['shared'], driveId: 'sd-1' });
    await files.onDisable(context(true));
    await files.onEnable(context(true));
    setTime(4);
    expect(idsOf(await files.run(context()))).toEqual(['between']);
    setTime(5);
    expect(await files.run(context())).toEqual([]);
  });

  it('PIE-2127 blank types watch every type', async () => {
    const propsValue: StaticPropsValue<typeof changes.props> = { behaviourNote: undefined, parentFolder: undefined, include_team_drives: false, include_file_content: false, file_types: [' , '] };
    const context = driveTestContext.triggerContext({ trigger: changes, propsValue, store: driveTestContext.memoryStore() });
    expect(idsOf(await changes.test(context))).toEqual(['old', 'old-gif']);
  });
});

describe('PIE-2109 the folder check of the triggers', () => {
  const context = ({ parentFolder, teamDrives }: { parentFolder: string; teamDrives: boolean }) =>
    driveTestContext.triggerContext({ trigger: files, propsValue: { parentFolder, include_team_drives: teamDrives, include_file_content: false }, store: driveTestContext.memoryStore() });

  it('a My Drive folder, and a shared one with the checkbox on, still enable', async () => {
    fakeDrive.addFile({ id: 'mine', mimeType: FOLDER });
    fakeDrive.addFile({ id: 'shared', mimeType: FOLDER, driveId: 'sd-1' });
    await expect(files.onEnable(context({ parentFolder: 'mine', teamDrives: false }))).resolves.toBeUndefined();
    await expect(files.onEnable(context({ parentFolder: 'shared', teamDrives: true }))).resolves.toBeUndefined();
  });
});

const watch = {
  newFile: ({ folder, teamDrives, isRepublish }: Watched) => {
    const store = driveTestContext.memoryStore();
    const context = driveTestContext.triggerContext({ trigger: files, propsValue: { parentFolder: folder, include_team_drives: teamDrives, include_file_content: false }, store, isRepublish });
    return { store, enable: () => files.onEnable(context), test: () => files.test(context) };
  },
  newFolder: ({ folder, teamDrives, isRepublish }: Watched) => {
    const store = driveTestContext.memoryStore();
    const context = driveTestContext.triggerContext({ trigger: folders, propsValue: { parentFolder: folder, include_team_drives: teamDrives }, store, isRepublish });
    return { store, enable: () => folders.onEnable(context), test: () => folders.test(context) };
  },
  changes: ({ folder, teamDrives, isRepublish }: Watched) => {
    const store = driveTestContext.memoryStore();
    const propsValue: StaticPropsValue<typeof changes.props> = { behaviourNote: undefined, parentFolder: folder, include_team_drives: teamDrives, include_file_content: false, file_types: [] };
    const context = driveTestContext.triggerContext({ trigger: changes, propsValue, store, isRepublish });
    return { store, enable: () => changes.onEnable(context), test: () => changes.test(context) };
  },
};

describe.each([
  { name: 'New File', on: watch.newFile },
  { name: 'New Folder', on: watch.newFolder },
  { name: 'New or Updated File', on: watch.changes },
])('$name, a folder that cannot be watched', ({ on }) => {
  beforeEach(() => {
    failFolderLookups();
    fakeDrive.addFile({ id: 'binned', name: 'Old plans', mimeType: FOLDER, trashed: true });
  });

  it.each([
    { teamDrives: false, isRepublish: false },
    { teamDrives: true, isRepublish: false },
    { teamDrives: false, isRepublish: true },
  ])('a folder in the bin stops Test and enable (%j)', async ({ teamDrives, isRepublish }) => {
    const { store, enable, test } = on({ folder: 'binned', teamDrives, isRepublish });
    const message = 'The folder "Old plans" is in the bin. Restore it in Google Drive or choose another folder.';
    await expect(test()).rejects.toThrow(message);
    await expect(enable()).rejects.toThrow(message);
    expect(store.data.size).toBe(0);
  });

  it('a folder that does not exist stops Test and enable with the reason of the lookup', async () => {
    const { store, enable, test } = on({ folder: 'lost', teamDrives: false });
    await expect(test()).rejects.toThrow('File not found: lost.');
    await expect(enable()).rejects.toThrow('File not found: lost.');
    await expect(on({ folder: 'lost', teamDrives: false, isRepublish: true }).enable()).rejects.toThrow('File not found: lost.');
    expect(store.data.size).toBe(0);
  });

  it('with Include Team Drives on, a failed lookup is ignored', async () => {
    const { enable, test } = on({ folder: 'lost', teamDrives: true });
    await expect(enable()).resolves.toBeUndefined();
    await expect(test()).resolves.toEqual([]);
  });

  it.each([...PASSING, SIGNED_OUT])('with Include Team Drives on, $status $reason stops Test and the first enable, but not a republish', async (refusal) => {
    fakeDrive.state.onLookup = () => refusal;
    const { store, enable, test } = on({ folder: 'far', teamDrives: true });
    await expect(test()).rejects.toThrow(refusal.message);
    await expect(enable()).rejects.toThrow(refusal.message);
    expect(store.data.size).toBe(0);
    await expect(on({ folder: 'far', teamDrives: true, isRepublish: true }).enable()).resolves.toBeUndefined();
  });

  it.each(NO_ACCESS)('with Include Team Drives on, $status $reason is ignored', async (refusal) => {
    fakeDrive.state.onLookup = () => refusal;
    const { enable, test } = on({ folder: 'far', teamDrives: true });
    await expect(test()).resolves.toEqual([]);
    await expect(enable()).resolves.toBeUndefined();
  });

  it('with Include Team Drives on, a network error stops the first enable, but not a republish', async () => {
    breakFolderLookups();
    await expect(on({ folder: 'offline', teamDrives: true }).enable()).rejects.toThrow('socket hang up');
    await expect(on({ folder: 'offline', teamDrives: true, isRepublish: true }).enable()).resolves.toBeUndefined();
  });

  it('a passing error stops the first enable, but not a republish', async () => {
    breakFolderLookups();
    await expect(on({ folder: 'offline', teamDrives: false }).enable()).rejects.toThrow('socket hang up');
    await expect(on({ folder: 'offline', teamDrives: false, isRepublish: true }).enable()).resolves.toBeUndefined();
  });
});

const search = {
  human: ({ folder, teamDrives, trashed = false }: SearchScope) =>
    googleDriveSearchFolder.run(driveTestContext.actionContext({ action: googleDriveSearchFolder, propsValue: { queryTerm: 'name', operator: 'contains', query: 'Report', type: 'all', parentFolder: folder, include_team_drives: teamDrives, includeTrashed: trashed } })),
  ai: ({ folder, teamDrives, trashed = false }: SearchScope) =>
    driveSearchFiles.run(driveTestContext.actionContext({ action: driveSearchFiles, propsValue: { query_term: 'name', operator: 'contains', value: 'Report', type: 'all', parent_folder_id: folder, include_team_drives: teamDrives, include_trashed: trashed } })),
};

describe.each([
  { step: 'Find File or Folder', run: search.human },
  { step: 'Search Files and Folders (AI)', run: search.ai },
])('PIE-2109 $step inside a parent folder', ({ run }) => {
  const found = (value: unknown) => idsOf(Array.isArray(value) ? value : []);
  const lookups = () => fakeDrive.state.requests.filter(({ path }) => path !== '/drive/v3/files');
  const lastList = () => fakeDrive.state.requests.at(-1)?.query;

  beforeEach(() => {
    fakeDrive.addFile({ id: 'mine', mimeType: FOLDER });
    fakeDrive.addFile({ id: 'my-report', name: 'Report', parents: ['mine'] });
    fakeDrive.addFile({ id: 'shared', mimeType: FOLDER, driveId: 'sd-1' });
    fakeDrive.addFile({ id: 'shared-report', name: 'Report', parents: ['shared'], driveId: 'sd-1' });
  });

  it('finds a file in a shared drive folder with Include Team Drives off', async () => {
    expect(found(await run({ folder: 'shared', teamDrives: false }))).toEqual(['shared-report']);
    expect(lastList()).toMatchObject({ corpora: 'drive', driveId: 'sd-1', includeItemsFromAllDrives: 'true' });
  });

  it.each([
    { folder: 'shared', parents: "'shared' in parents and ", ids: ['shared-report'], checks: 1 },
    { folder: 'mine', parents: "'mine' in parents and ", ids: ['my-report'], checks: 1 },
    { folder: undefined, parents: '', ids: ['my-report', 'shared-report'], checks: 0 },
    { folder: '', parents: '', ids: ['my-report', 'shared-report'], checks: 0 },
  ])('with Include Team Drives on, folder $folder sends one all-drives request, after $checks bin check', async ({ folder, parents, ids, checks }) => {
    expect(found(await run({ folder, teamDrives: true }))).toEqual(ids);
    expect(lookups()).toHaveLength(checks);
    expect(fakeDrive.state.requests).toHaveLength(checks + 1);
    expect(lastList()).toEqual({
      q: `name contains 'Report' and ${parents}trashed = false`,
      fields: expect.stringMatching(/^nextPageToken, incompleteSearch, files\(/),
      includeItemsFromAllDrives: 'true',
      supportsAllDrives: 'true',
      corpora: 'allDrives',
      pageSize: '1000',
    });
  });

  it.each([...PASSING, SIGNED_OUT])('with Include Team Drives on, $status $reason fails only when nothing was found', async (refusal) => {
    fakeDrive.state.onLookup = () => refusal;
    await expect(run({ folder: 'far', teamDrives: true })).rejects.toThrow(refusal.message);
    fakeDrive.addFile({ id: 'far-report', name: 'Report', parents: ['far'], driveId: 'sd-1' });
    expect(found(await run({ folder: 'far', teamDrives: true }))).toEqual(['far-report']);
    expect(lastList()).toMatchObject({ corpora: 'allDrives' });
    expect(lastList()).not.toHaveProperty('driveId');
  });

  it.each(NO_ACCESS)('with Include Team Drives on, $status $reason and nothing found is an empty list', async (refusal) => {
    fakeDrive.state.onLookup = () => refusal;
    expect(await run({ folder: 'far', teamDrives: true })).toEqual([]);
  });

  it('with Include Team Drives on, nothing found in an unknown folder is an empty list', async () => {
    failFolderLookups();
    expect(await run({ folder: 'lost', teamDrives: true })).toEqual([]);
  });

  it.each([false, true])('a parent folder in the bin is an error, unless Include Trashed is on (Include Team Drives %j)', async (teamDrives) => {
    fakeDrive.addFile({ id: 'binned', name: 'Old plans', mimeType: FOLDER, trashed: true });
    fakeDrive.addFile({ id: 'binned-report', name: 'Report', parents: ['binned'], trashed: true });
    await expect(run({ folder: 'binned', teamDrives })).rejects.toThrow('The folder "Old plans" is in the bin. Restore it in Google Drive, choose another folder, or turn on Include Trashed.');
    expect(found(await run({ folder: 'binned', teamDrives, trashed: true }))).toEqual(['binned-report']);
  });

  it('an incomplete search of one shared drive does not say to turn off a checkbox that is off', async () => {
    fakeDrive.state.onList = () => ({ files: [], incompleteSearch: true });
    await expect(run({ folder: 'shared', teamDrives: false })).rejects.toThrow('Google Drive could not search every file in shared drive sd-1. Try again.');
  });

  it('keeps the request for a My Drive folder', async () => {
    expect(found(await run({ folder: 'mine', teamDrives: false }))).toEqual(['my-report']);
    expect(lastList()).toMatchObject({ corpora: 'user', includeItemsFromAllDrives: 'false' });
  });

  it('a folder lookup that fails keeps the My Drive request', async () => {
    failFolderLookups();
    fakeDrive.addFile({ id: 'lost-report', name: 'Report', parents: ['lost'] });
    expect(found(await run({ folder: 'lost', teamDrives: false }))).toEqual(['lost-report']);
    expect(lastList()).toMatchObject({ corpora: 'user', includeItemsFromAllDrives: 'false' });
    expect(lastList()).not.toHaveProperty('driveId');
  });

  it('nothing found after a failed lookup fails with the reason of the lookup', async () => {
    failFolderLookups();
    await expect(run({ folder: 'lost', teamDrives: false })).rejects.toThrow('File not found: lost.');
  });

  it('nothing found after a lookup that worked is still an empty list', async () => {
    fakeDrive.addFile({ id: 'empty', mimeType: FOLDER });
    expect(await run({ folder: 'empty', teamDrives: false })).toEqual([]);
  });

  it.each([undefined, ''])('no parent folder (%j) keeps the My Drive request and looks nothing up', async (folder) => {
    await run({ folder, teamDrives: false });
    expect(lookups()).toEqual([]);
    expect(fakeDrive.state.requests).toHaveLength(1);
    expect(lastList()).toMatchObject({ corpora: 'user', includeItemsFromAllDrives: 'false', supportsAllDrives: 'true' });
    expect(lastList()).not.toHaveProperty('driveId');
  });
});

const listing = {
  human: ({ folderId, trashed = false, teamDrives = false }: ListedFolder) =>
    googleDriveListFiles.run(driveTestContext.actionContext({ action: googleDriveListFiles, propsValue: { folderId, depthLevel: 1, downloadFiles: false, include_team_drives: teamDrives, includeTrashed: trashed }, files: fakeDrive.files })),
  ai: ({ folderId, trashed = false, teamDrives = false }: ListedFolder) =>
    driveListFiles.run(driveTestContext.actionContext({ action: driveListFiles, propsValue: { folder_id: folderId, depth_level: 1, download_files: false, include_team_drives: teamDrives, include_trashed: trashed }, files: fakeDrive.files })),
  zip: ({ folderId, teamDrives = false }: ListedFolder) =>
    driveExportFolderAsZip.run(driveTestContext.actionContext({ action: driveExportFolderAsZip, propsValue: { folderId, includeTeamDrives: teamDrives, googleDocsFormat: 'skip', googleSheetsFormat: 'xlsx', googleSlidesFormat: 'pptx', duplicatePathWarning: undefined, outputFileName: 'out.zip', usePassword: false, passwordOptions: {} }, files: fakeDrive.files })),
};

describe.each([
  { step: 'List Files', run: listing.human },
  { step: 'List Folder Contents (AI)', run: listing.ai },
  { step: 'Export Folder as Zip', run: listing.zip },
])('PIE-2109 $step with Include Team Drives off', ({ run }) => {
  beforeEach(() => failFolderLookups());

  it('nothing found after a failed lookup fails with the reason of the lookup', async () => {
    await expect(run({ folderId: 'lost' })).rejects.toThrow('File not found: lost.');
  });

  it('a file found after a failed lookup is returned as before', async () => {
    fakeDrive.addFile({ id: 'child', parents: ['lost'] });
    await expect(run({ folderId: 'lost' })).resolves.toBeDefined();
  });

  it('an empty folder whose lookup worked is still a success', async () => {
    fakeDrive.addFile({ id: 'empty', mimeType: FOLDER });
    await expect(run({ folderId: 'empty' })).resolves.toBeDefined();
  });
});

describe('a source folder in the bin', () => {
  beforeEach(() => {
    fakeDrive.addFile({ id: 'binned', name: 'Old plans', mimeType: FOLDER, trashed: true });
    fakeDrive.addFile({ id: 'child', parents: ['binned'], trashed: true });
  });

  it.each([
    { step: 'List Files', run: listing.human, teamDrives: false },
    { step: 'List Files', run: listing.human, teamDrives: true },
    { step: 'List Folder Contents (AI)', run: listing.ai, teamDrives: false },
    { step: 'List Folder Contents (AI)', run: listing.ai, teamDrives: true },
  ])('$step fails, unless Include Trashed is on (Include Team Drives $teamDrives)', async ({ run, teamDrives }) => {
    await expect(run({ folderId: 'binned', teamDrives })).rejects.toThrow('The folder "Old plans" is in the bin. Restore it in Google Drive, choose another folder, or turn on Include Trashed.');
    const { files: listed } = driveTestContext.listFilesResult(await run({ folderId: 'binned', teamDrives, trashed: true }));
    expect(idsOf(Array.isArray(listed) ? listed : [])).toEqual(['child']);
  });

  it.each([false, true])('Export Folder as Zip fails and does not name Include Trashed, which it does not have (Include Team Drives %j)', async (teamDrives) => {
    await expect(listing.zip({ folderId: 'binned', teamDrives })).rejects.toThrow('The folder "Old plans" is in the bin. Restore it in Google Drive or choose another folder.');
    expect(fakeDrive.state.written).toEqual([]);
  });
});

it('PIE-2109 Export Folder as Zip does not fail when a failed lookup is followed by only left-out files', async () => {
  failFolderLookups();
  fakeDrive.addFile({ id: 'doc', mimeType: 'application/vnd.google-apps.document', parents: ['lost'] });
  await expect(listing.zip({ folderId: 'lost' })).resolves.toBeDefined();
});

describe('PIE-2093 shortcuts', () => {
  it('a shortcut to a folder is a clear error', async () => {
    fakeDrive.addFile({ id: 'folder', mimeType: FOLDER });
    fakeDrive.addFile({ id: 'to-folder', mimeType: SHORTCUT, shortcutDetails: { targetId: 'folder', targetMimeType: FOLDER } });
    const context = driveTestContext.actionContext({ action: readFile, propsValue: { fileId: 'to-folder', fileName: undefined }, files: fakeDrive.files });
    await expect(readFile.run(context)).rejects.toThrow('points to a folder');
    expect(fakeDrive.state.written).toEqual([]);
  });
});

describe('PIE-2118 the destination check', () => {
  it('a lookup that fails leaves the error to the main call', async () => {
    failFolderLookups();
    fakeDrive.addFile({ id: 'file' });
    const context = driveTestContext.actionContext({ action: driveCreateFolder, propsValue: { folder_name: 'New', parent_folder_id: 'lost' } });
    await driveCreateFolder.run(context);
    expect(fakeDrive.state.requests.at(-1)).toMatchObject({ method: 'POST', body: { parents: ['lost'] } });
  });

  const createIn = (folderId: string) => driveCreateFolder.run(driveTestContext.actionContext({ action: driveCreateFolder, propsValue: { folder_name: 'New', parent_folder_id: folderId } }));
  const writes = () => fakeDrive.state.requests.filter(({ method }) => method !== 'GET');

  it.each(PASSING)('$status $reason stops the step before anything is saved', async (refusal) => {
    fakeDrive.state.onLookup = () => refusal;
    await expect(createIn('far')).rejects.toThrow(`Google Drive could not check the destination folder: ${refusal.message}. Try again.`);
    expect(writes()).toEqual([]);
  });

  it.each([...NO_ACCESS, SIGNED_OUT])('$status $reason is left to the main call', async (refusal) => {
    fakeDrive.state.onLookup = () => refusal;
    await createIn('far');
    expect(writes()).toHaveLength(1);
  });

  it('a passing error stops the step before anything is saved', async () => {
    breakFolderLookups();
    const context = driveTestContext.actionContext({ action: driveCreateFolder, propsValue: { folder_name: 'New', parent_folder_id: 'offline' } });
    await expect(driveCreateFolder.run(context)).rejects.toThrow('Google Drive could not check the destination folder');
    expect(fakeDrive.state.requests.filter(({ method }) => method !== 'GET')).toEqual([]);
  });

  it('stops after 10 seconds and does not call the folder missing or binned', async () => {
    vi.useFakeTimers();
    const client = await createGoogleClient(driveTestContext.connection);
    client.transporter.defaults.fetchImplementation = () => new Promise<Response>(() => undefined);
    const outcomes: string[] = [];
    void driveDestination
      .assertUsable({ drive: googleDrive({ version: 'v3', auth: client }), folderId: 'slow' })
      .then(() => outcomes.push('usable'), (error) => outcomes.push(String(error)));
    await vi.advanceTimersByTimeAsync(9_000);
    expect(outcomes).toEqual([]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(outcomes).toEqual(['Error: Google Drive took too long to check the destination folder. Try again.']);
  });

  it.each(['', ' '])('PIE-2106 the AI step stops on the blank destination %j before any request', async (folderId) => {
    fakeDrive.addFile({ id: 'file', parents: ['folder'] });
    const context = driveTestContext.actionContext({ action: driveMoveFile, propsValue: { file_id: 'file', folder_id: folderId } });
    await expect(driveMoveFile.run(context)).rejects.toThrow('is empty');
    expect(fakeDrive.state.requests).toEqual([]);
  });

  it('PIE-2106 "root" moves to My Drive without a lookup of the folder', async () => {
    fakeDrive.addFile({ id: 'file', parents: ['folder'] });
    await driveMoveFile.run(driveTestContext.actionContext({ action: driveMoveFile, propsValue: { file_id: 'file', folder_id: 'root' } }));
    expect(fakeDrive.state.files.get('file')?.parents).toEqual(['my-root']);
    expect(fakeDrive.state.requests.map(({ path }) => path)).not.toContain('/drive/v3/files/root');
  });
});

describe('search query', () => {
  const base = { queryTerm: 'fullText', operator: '=', parentFolder: undefined, type: 'all' };

  it('PIE-2078 a quote inside the phrase becomes a space, an apostrophe is escaped', () => {
    expect(buildDriveSearchQuery({ ...base, query: `the "big" plan` })).toBe(`fullText contains '"the  big  plan"' and trashed = false`);
    expect(buildDriveSearchQuery({ ...base, query: `Jane's plan` })).toBe(`fullText contains '"Jane\\'s plan"' and trashed = false`);
  });

  it('PIE-2078 another operator on the text inside a file is a clear error', () => {
    expect(() => buildDriveSearchQuery({ ...base, operator: '!=', query: 'plan' })).toThrow('Use Contains or Equals');
  });

  it.each([undefined, '', ' ', '"'])('PIE-2123 blank text %j is refused', (query) => {
    expect(() => buildDriveSearchQuery({ ...base, query })).toThrow('Search Text is empty');
  });

  it('PIE-2049 a search on trashed keeps its own filter', () => {
    expect(buildDriveSearchQuery({ ...base, queryTerm: 'trashed', query: 'true' })).toBe("trashed = 'true'");
  });

  it('PIE-2049 Include Trashed finds a binned file to restore', async () => {
    fakeDrive.addFile({ id: 'binned', name: 'Plan', trashed: true });
    const propsValue = { query_term: 'name', operator: '=', value: 'Plan', type: 'all', parent_folder_id: undefined, include_team_drives: false, include_trashed: true };
    const found = await driveSearchFiles.run(driveTestContext.actionContext({ action: driveSearchFiles, propsValue }));
    expect(idsOf(Array.isArray(found) ? found : [])).toEqual(['binned']);
  });
});

describe('sharing', () => {
  beforeEach(() => fakeDrive.addFile({ id: 'file' }));

  it('PIE-2125 another error keeps its own message', async () => {
    const context = driveTestContext.actionContext({ action: driveShareFile, propsValue: { file_id: 'missing', user_email: EMAIL, role: 'reader', send_invitation_email: true } });
    await expect(driveShareFile.run(context)).rejects.toThrow('File not found: missing.');
  });

  it('Share File or Folder declares the email and name it returns', async () => {
    const context = driveTestContext.actionContext({ action: addPermission, propsValue: { fileId: 'file', user_email: EMAIL, permission_name: 'reader', send_invitation_email: false, include_team_drives: false } });
    expect(await addPermission.run(context)).toMatchObject({ emailAddress: EMAIL, displayName: 'Jane Doe' });
    expect(updatePermissionsActionOutputSchema.fields.map(({ key }) => key)).toEqual(expect.arrayContaining(['emailAddress', 'displayName']));
  });

  it('PIE-2126 a blank email never matches the anyone-with-the-link permission', async () => {
    fakeDrive.state.permissions.set('file', [{ id: 'anyoneWithLink', type: 'anyone', role: 'reader' }]);
    const context = driveTestContext.actionContext({ action: driveRemovePermission, propsValue: { file_id: 'file', user_email: ' ', role: 'reader' } });
    expect(await driveRemovePermission.run(context)).toMatchObject({ removed: false });
    expect(fakeDrive.state.permissions.get('file')).toHaveLength(1);
  });

  describe('List Permissions on a shared drive item with 230 people', () => {
    const list = () => driveListPermissions.run(driveTestContext.actionContext({ action: driveListPermissions, propsValue: { file_id: 'team-file' } }));

    beforeEach(() => {
      fakeDrive.addFile({ id: 'team-file', driveId: 'sd-1' });
      fakeDrive.state.permissions.set('team-file', Array.from({ length: 230 }, (_, index) => ({ id: `perm-${index}`, type: 'user', role: 'reader' })));
    });

    it('reads every page', async () => {
      const { count, permissions } = Object(await list());
      expect(count).toBe(230);
      expect(new Set(idsOf(permissions)).size).toBe(230);
    });

    it('fails when a later page fails', async () => {
      const read = fakeDrive.state.permissions.get.bind(fakeDrive.state.permissions);
      const pages = vi.spyOn(fakeDrive.state.permissions, 'get').mockImplementation((id) => {
        if (pages.mock.calls.length > 1) throw new Error('socket hang up');
        return read(id);
      });
      await expect(list()).rejects.toThrow('socket hang up');
    });
  });

  it('the permission steps ask for the fields they declare', async () => {
    await driveListPermissions.run(driveTestContext.actionContext({ action: driveListPermissions, propsValue: { file_id: 'file' } }));
    expect(fakeDrive.state.requests.at(-1)?.query['fields']).toMatch(/nextPageToken.*displayName,photoLink,deleted,pendingOwner/);
    await driveSetPublicAccess.run(driveTestContext.actionContext({ action: driveSetPublicAccess, propsValue: { file_id: 'file', role: 'reader' }, files: fakeDrive.files }));
    expect(fakeDrive.state.requests.find(({ method }) => method === 'POST')?.query['fields']).toContain('permissionDetails');
  });

  it('Get Account & Storage Info asks for the upload limit it declares', async () => {
    await driveGetAbout.run(driveTestContext.actionContext({ action: driveGetAbout, propsValue: {} })).catch(() => undefined);
    expect(fakeDrive.state.requests.at(-1)?.query['fields']).toContain('maxUploadSize');
  });
});

describe('fields kept from before', () => {
  it('PIE-2061 a shared drive item still returns its drive ID', async () => {
    fakeDrive.addFile({ id: 'shared', driveId: 'sd-1' });
    const result = await driveGetFile.run(driveTestContext.actionContext({ action: driveGetFile, propsValue: { file_id: 'shared' } }));
    expect(result).toMatchObject({ driveId: 'sd-1' });
  });

  it('PIE-2065 List Folder Contents still returns parents', async () => {
    fakeDrive.addFile({ id: 'child', parents: ['folder'] });
    const propsValue = { folder_id: 'folder', depth_level: 1, download_files: false, include_team_drives: false, include_trashed: false };
    const result = driveTestContext.listFilesResult(await driveListFiles.run(driveTestContext.actionContext({ action: driveListFiles, propsValue })));
    expect(result.files).toEqual([expect.objectContaining({ id: 'child', parents: ['folder'], trashed: false })]);
  });
});

describe('PIE-2117 the folder list', () => {
  it('stops after five empty pages and says that it is not complete', async () => {
    fakeDrive.state.onList = () => ({ files: [], nextPageToken: 'more' });
    const result = await common.fetchFolderDropdownOptions({ auth: driveTestContext.connection, searchValue: undefined, includeTeamDrives: true });
    expect(fakeDrive.state.requests).toHaveLength(5);
    expect(result.placeholder).toMatch(/not complete/i);
  });
});

describe('PIE-2099 file names', () => {
  it.each([
    { name: 'plan.v2', mimeType: 'application/octet-stream', expected: 'plan.v2' },
    { name: 'backup.2026', mimeType: 'application/octet-stream', expected: 'backup.2026.bin' },
    { name: 'photo.JPG', mimeType: 'image/jpeg', expected: 'photo.JPG' },
    { name: 'scan', mimeType: undefined, expected: 'scan' },
    { name: 'plan.dwg', mimeType: undefined, expected: 'plan.dwg' },
    { name: 'plan.dwg', mimeType: 'image/vnd.dwg', expected: 'plan.dwg' },
    { name: 'plan.dwg', mimeType: 'image/x-dwg', expected: 'plan.dwg' },
    { name: 'plan', mimeType: 'image/vnd.dwg', expected: 'plan.dwg' },
    { name: 'Contract with acme.com', mimeType: 'application/pdf', expected: 'Contract with acme.com.pdf' },
    { name: 'Minutes.in', mimeType: 'application/pdf', expected: 'Minutes.in.pdf' },
    { name: 'Report 1.123', mimeType: 'application/pdf', expected: 'Report 1.123.pdf' },
    { name: 'Notes for acme.com', mimeType: 'application/x-made-up', expected: 'Notes for acme.com' },
    { name: 'data.csv', mimeType: 'application/vnd.ms-excel', expected: 'data.csv' },
    { name: 'data.csv', mimeType: 'text/plain', expected: 'data.csv' },
    { name: 'readme.md', mimeType: 'text/plain; charset=utf-8', expected: 'readme.md' },
    { name: 'Notes for acme.com', mimeType: 'text/plain', expected: 'Notes for acme.com.txt' },
    { name: 'data', mimeType: 'application/vnd.ms-excel', expected: 'data.xls' },
    { name: 'map.geojson', mimeType: 'application/json', expected: 'map.geojson' },
    { name: 'notebook.ipynb', mimeType: 'application/json', expected: 'notebook.ipynb' },
    { name: 'clip.m4v', mimeType: 'video/mp4', expected: 'clip.m4v' },
    { name: 'settings.toml', mimeType: 'text/plain', expected: 'settings.toml' },
    { name: 'deploy.sh', mimeType: 'text/plain', expected: 'deploy.sh' },
    { name: 'photo.jfif', mimeType: 'image/jpeg', expected: 'photo.jfif' },
    { name: 'app.cfg', mimeType: 'text/plain', expected: 'app.cfg' },
    { name: 'prod.env', mimeType: 'text/plain', expected: 'prod.env' },
    { name: 'log4j.properties', mimeType: 'text/plain', expected: 'log4j.properties' },
    { name: 'events.jsonl', mimeType: 'text/plain', expected: 'events.jsonl' },
    { name: 'Notes for acme.com', mimeType: 'text/plain', expected: 'Notes for acme.com.txt' },
    { name: 'Notes for acme.com', mimeType: 'text/html; charset=utf-8', expected: 'Notes for acme.com.html' },
  ])('$name ($mimeType) becomes $expected', ({ name, mimeType, expected }) => {
    expect(fileNaming.withExtension({ name, mimeType })).toBe(expected);
  });
});

describe('PIE-2099 Download File with an empty File Name', () => {
  it.each([
    { name: 'Contract with acme.com', mimeType: 'application/pdf', expected: 'item.pdf' },
    { name: 'Minutes.in', mimeType: 'application/pdf', expected: 'item.pdf' },
    { name: 'Report 1.123', mimeType: 'application/pdf', expected: 'item.pdf' },
    { name: 'Photo by site.com', mimeType: 'image/jpeg', expected: 'item.jpeg' },
    { name: 'plan.dwg', mimeType: 'image/vnd.dwg', expected: 'item.dwg' },
    { name: 'Notes for acme.com', mimeType: 'application/x-made-up', expected: 'item.com' },
    { name: 'plan.dwg', mimeType: 'image/x-dwg', expected: 'item.dwg' },
    { name: 'data.csv', mimeType: 'application/vnd.ms-excel', expected: 'item.csv' },
    { name: 'map.geojson', mimeType: 'application/json', expected: 'item.geojson' },
    { name: 'clip.m4v', mimeType: 'video/mp4', expected: 'item.m4v' },
    { name: 'settings.toml', mimeType: 'text/plain', expected: 'item.toml' },
    { name: 'deploy.sh', mimeType: 'text/plain', expected: 'item.sh' },
    { name: 'photo.jfif', mimeType: 'image/jpeg', expected: 'item.jfif' },
    { name: 'data.json', mimeType: 'text/plain', expected: 'item.json' },
    { name: 'Notes for acme.com', mimeType: 'text/html; charset=utf-8', expected: 'item.html' },
  ])('$name ($mimeType) is saved as $expected', async ({ name, mimeType, expected }) => {
    fakeDrive.addFile({ id: 'item', name, mimeType });
    await readFile.run(driveTestContext.actionContext({ action: readFile, propsValue: { fileId: 'item', fileName: undefined }, files: fakeDrive.files }));
    expect(fakeDrive.state.written.map(({ fileName }) => fileName)).toEqual([expected]);
  });
});

type SearchScope = { folder: string | undefined; teamDrives: boolean; trashed?: boolean };

type ListedFolder = { folderId: string; trashed?: boolean; teamDrives?: boolean };

type Watched = { folder: string; teamDrives: boolean; isRepublish?: boolean };
