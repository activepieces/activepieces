import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { googleDriveSearchFolder } from '../src/lib/action/search-folder-or-file.action';
import { driveSearchFiles } from '../src/lib/action/drive-search-files';
import { driveSearchFilesOutputSchema } from '../src/lib/output-schemas';
import { driveTestContext } from './drive-test-context';
import { fakeDrive } from './fake-drive';

vi.mock('../src/lib/auth', async (importOriginal) => {
  const { fakeDrive: drive } = await import('./fake-drive');
  return drive.patchAuth(await importOriginal());
});

beforeEach(() => {
  fakeDrive.reset();
  fakeDrive.addFile({ id: 'live', name: 'Quarterly Report' });
  fakeDrive.addFile({ id: 'binned', name: 'Quarterly Report', trashed: true });
  fakeDrive.addFile({ id: 'other', name: 'Holiday photos' });
});
afterEach(() => vi.unstubAllGlobals());

const human = ({ field = 'name', match = 'contains', text }: Search) =>
  googleDriveSearchFolder.run(driveTestContext.actionContext({ action: googleDriveSearchFolder, propsValue: { queryTerm: field, operator: match, query: text, type: 'all', parentFolder: undefined, include_team_drives: false, includeTrashed: false } }));
const ai = ({ field = 'name', match = 'contains', text }: Search) =>
  driveSearchFiles.run(driveTestContext.actionContext({ action: driveSearchFiles, propsValue: { query_term: field, operator: match, value: text, type: 'all', parent_folder_id: undefined, include_team_drives: false, include_trashed: false } }));

const ids = (value: unknown) => (Array.isArray(value) ? value : []).map((file: { id: string }) => file.id);

describe.each([
  { step: 'Find File or Folder', run: human },
  { step: 'Search Files and Folders (AI)', run: ai },
])('$step', ({ run }) => {
  it('PIE-2078 Text Inside the File with Equals searches the exact phrase', async () => {
    expect(ids(await run({ field: 'fullText', match: '=', text: 'Quarterly Report' }))).toContain('live');
    expect(fakeDrive.state.requests.at(-1)?.query['q']).toContain(`fullText contains '"Quarterly Report"'`);
  });

  it.each(['', '   '])('PIE-2123 an empty search text (%j) stops before calling Drive', async (text) => {
    await expect(run({ text })).rejects.toThrow('Search Text is empty');
    expect(fakeDrive.state.requests).toEqual([]);
  });

  it('PIE-2049 (pair) leaves out files in the bin', async () => {
    expect(ids(await run({ text: 'Quarterly' }))).toEqual(['live']);
  });
});

describe('PIE-2074 the form says that Contains matches the start of a word', () => {
  it('Find File or Folder', () => {
    const { operator } = googleDriveSearchFolder.props;
    const contains = operator.options.options.find((option) => option.value === 'contains');
    expect(operator.description).toMatch(/start of (a|each) word/i);
    expect(Object(contains).description).toMatch(/start of (a|each) word/i);
  });

  it('Search Files and Folders (AI)', () => {
    expect(driveSearchFiles.props.operator.description).toMatch(/start of (a|each) word/i);
  });
});

describe('PIE-2069 the AI search describes the list it returns', () => {
  const field = Object(driveSearchFilesOutputSchema.fields[0]);

  it('puts the list at the root, not under "files"', async () => {
    expect(Array.isArray(await ai({ text: 'Quarterly' }))).toBe(true);
    expect(field.value).toBe('');
  });

  it('asks Drive for every field it declares', async () => {
    const [first] = Object(await ai({ text: 'Quarterly' }));
    expect(Object.keys(first)).toEqual(expect.arrayContaining(field.listItems.map((item: { key: string }) => item.key)));
  });
});

type Search = { field?: string; match?: string; text: string };
