import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setPublicAccess } from '../src/lib/action/set-public-access';
import { driveSetPublicAccess } from '../src/lib/action/drive-set-public-access';
import { driveSetPublicAccessOutputSchema, setPublicAccessActionOutputSchema } from '../src/lib/output-schemas';
import { driveTestContext } from './drive-test-context';
import { fakeDrive } from './fake-drive';

vi.mock('../src/lib/auth', async (importOriginal) => {
  const { fakeDrive: drive } = await import('./fake-drive');
  return drive.patchAuth(await importOriginal());
});

beforeEach(() => fakeDrive.reset());
afterEach(() => vi.unstubAllGlobals());

const human = (fileId: string) =>
  setPublicAccess.run(driveTestContext.actionContext({ action: setPublicAccess, propsValue: { fileId, role: 'reader' }, files: fakeDrive.files }));
const ai = (fileId: string) =>
  driveSetPublicAccess.run(driveTestContext.actionContext({ action: driveSetPublicAccess, propsValue: { file_id: fileId, role: 'reader' }, files: fakeDrive.files }));

describe.each([
  { step: 'Set Public Access', run: human, schema: setPublicAccessActionOutputSchema },
  { step: 'Set Public Access (AI)', run: ai, schema: driveSetPublicAccessOutputSchema },
])('$step', ({ run, schema }) => {
  it('PIE-2056 returns the Google Drive links of a file', async () => {
    fakeDrive.addFile({ id: 'report' });
    expect(await run('report')).toMatchObject({
      role: 'reader',
      webViewLink: 'https://drive.google.com/file/d/report/view',
      webContentLink: 'https://drive.google.com/uc?id=report',
      downloadUrl: 'https://files.example/report',
    });
  });

  it('PIE-2056 lists the links in the data picker', () => {
    expect(schema.fields.map((field) => field.key)).toEqual(expect.arrayContaining(['webViewLink', 'webContentLink', 'downloadUrl']));
  });

  it('PIE-2053 a copy over the size limit does not fail the step after the file is public', async () => {
    fakeDrive.addFile({ id: 'video', mimeType: 'video/mp4', bytes: 'x'.repeat(50) });
    fakeDrive.state.writeLimitBytes = 10;
    const result = await run('video').catch((error: unknown) => error);
    expect(fakeDrive.state.permissions.get('video')).toHaveLength(1);
    expect(result).toMatchObject({ role: 'reader', downloadUrl: null, downloadError: expect.stringContaining('maximum supported size') });
  });

  it('PIE-2053 a Google Form is made public without failing the step', async () => {
    fakeDrive.addFile({ id: 'form', mimeType: 'application/vnd.google-apps.form' });
    const result = await run('form').catch((error: unknown) => error);
    expect(result).toMatchObject({ role: 'reader', webViewLink: 'https://drive.google.com/file/d/form/view', downloadUrl: null });
  });
});
