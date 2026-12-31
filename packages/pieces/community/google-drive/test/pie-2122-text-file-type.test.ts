import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { driveCreateFileFromText } from '../src/lib/action/drive-create-file-from-text';
import { driveTestContext } from './drive-test-context';
import { fakeDrive } from './fake-drive';

vi.mock('../src/lib/auth', async (importOriginal) => {
  const { fakeDrive: drive } = await import('./fake-drive');
  return drive.patchAuth(await importOriginal());
});

beforeEach(() => fakeDrive.reset());
afterEach(() => vi.unstubAllGlobals());

const run = (contentType: string) =>
  driveCreateFileFromText.run(driveTestContext.actionContext({ action: driveCreateFileFromText, propsValue: { file_name: 'notes.txt', text: 'hi', content_type: contentType, parent_folder_id: undefined } }));

describe('PIE-2122 Create File from Text (AI) stores text as text/plain', () => {
  it('offers and defaults to text/plain', () => {
    const { options, defaultValue } = driveCreateFileFromText.props.content_type;
    expect(defaultValue).toBe('text/plain');
    expect(options.options.map(({ value }) => value)).toEqual(['text/plain', 'text/csv', 'text/xml']);
  });

  it('converts plain/text saved in an existing flow', async () => {
    await run('plain/text');
    expect(fakeDrive.state.requests.at(-1)?.body).toMatchObject({ mimeType: 'text/plain' });
  });

  it('control: CSV is sent as is', async () => {
    await run('text/csv');
    expect(fakeDrive.state.requests.at(-1)?.body).toMatchObject({ mimeType: 'text/csv' });
  });
});
