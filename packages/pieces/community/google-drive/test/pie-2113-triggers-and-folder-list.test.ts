import { StaticPropsValue } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newFile } from '../src/lib/triggers/new-file';
import { newFolder } from '../src/lib/triggers/new-folder';
import { newOrUpdatedFile } from '../src/lib/triggers/new-or-updated-file';
import { common } from '../src/lib/common';
import { driveTestContext } from './drive-test-context';
import { fakeDrive, FakeFile } from './fake-drive';

vi.mock('../src/lib/auth', async (importOriginal) => {
  const { fakeDrive: drive } = await import('./fake-drive');
  return drive.patchAuth(await importOriginal());
});

beforeEach(() => fakeDrive.reset());
afterEach(() => vi.unstubAllGlobals());

const files = driveTestContext.asPolling(newFile);
const changes = driveTestContext.asPolling(newOrUpdatedFile);
const idsOf = (items: unknown[]) => driveTestContext.driveEvents(items).map(({ id }) => id).sort();

function addRecent({ id, mimeType }: { id: string; mimeType?: string }) {
  const time = new Date(Date.now() - 30_000).toISOString();
  fakeDrive.addFile({ id, mimeType, createdTime: time, modifiedTime: time });
}

function recentStore() {
  const store = driveTestContext.memoryStore();
  store.write('lastPoll', Date.now() - 5 * 60_000);
  return store;
}

describe('PIE-2113 New File leaves shortcuts out', () => {
  const context = () =>
    driveTestContext.triggerContext({ trigger: files, propsValue: { parentFolder: undefined, include_team_drives: false, include_file_content: false }, store: recentStore() });

  beforeEach(() => {
    addRecent({ id: 'upload' });
    addRecent({ id: 'shortcut', mimeType: 'application/vnd.google-apps.shortcut' });
  });

  it('in the poll', async () => {
    expect(idsOf(await files.run(context()))).toEqual(['upload']);
  });

  it('in Test', async () => {
    expect(idsOf(await files.test(context()))).toEqual(['upload']);
  });
});

describe('PIE-2127 New or Updated File accepts types typed with commas', () => {
  const context = (types: string[]) => {
    const propsValue: StaticPropsValue<typeof changes.props> = { behaviourNote: undefined, parentFolder: undefined, include_team_drives: false, include_file_content: false, file_types: types };
    return driveTestContext.triggerContext({ trigger: changes, propsValue, store: recentStore() });
  };

  beforeEach(() => {
    addRecent({ id: 'gif', mimeType: 'image/gif' });
    addRecent({ id: 'webp', mimeType: 'image/webp' });
    addRecent({ id: 'pdf' });
  });

  it.each([{ types: ['image/gif, image/webp'] }, { types: ['image/gif,image/webp,'] }, { types: ['image/gif', 'image/webp'] }])('$types in the poll and in Test', async ({ types }) => {
    expect(idsOf(await changes.run(context(types)))).toEqual(['gif', 'webp']);
    expect(idsOf(await changes.test(context(types)))).toEqual(['gif', 'webp']);
  });

  it('the help text shows the format', () => {
    expect(newOrUpdatedFile.props.file_types.description).toMatch(/comma/i);
  });
});

describe('PIE-2128 the help text says that an item with an old creation date is skipped', () => {
  it('New File points to New or Updated File', () => {
    expect(newFile.description).toMatch(/creation date/i);
    expect(newFile.description).toContain('New or Updated File');
  });

  it('New Folder', () => {
    expect(newFolder.description).toMatch(/creation date/i);
  });
});

describe('PIE-2117 the folder list says when it is not complete', () => {
  const options = (includeTeamDrives: boolean) => common.fetchFolderDropdownOptions({ auth: driveTestContext.connection, searchValue: undefined, includeTeamDrives });
  const folder: FakeFile = { id: 'invoices', kind: 'drive#file', name: 'Invoices', mimeType: 'application/vnd.google-apps.folder', parents: [], trashed: false, createdTime: '', modifiedTime: '' };

  it('shows a note when Google did not search every drive', async () => {
    fakeDrive.state.onList = () => ({ files: [folder], incompleteSearch: true });
    const result = await options(true);
    expect(result.options).toHaveLength(1);
    expect(result.placeholder).toMatch(/not complete/i);
  });

  it('reads on when the first page is empty', async () => {
    fakeDrive.state.onList = ({ pageToken }) => (pageToken ? { files: [folder] } : { files: [], nextPageToken: 'page-2' });
    const result = await options(false);
    expect(result.options).toEqual([{ label: 'Invoices', value: 'invoices' }]);
    expect(result.placeholder).toBeUndefined();
  });
});
