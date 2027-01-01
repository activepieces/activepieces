import { afterEach, describe, expect, test, vi } from 'vitest';
import { createSignedUrl } from '../src/lib/actions/create-signed-url';
import { downloadFile } from '../src/lib/actions/download-file';
import { uploadFile } from '../src/lib/actions/upload-file';
import { fakeSupabase } from './helpers/fake-supabase';

function upload({ filePath, filename = 'report.pdf' }: { filePath: string; filename?: string }) {
  const file = { filename, extension: filename.split('.').pop(), base64: Buffer.from('data').toString('base64') };
  return fakeSupabase.run({ step: uploadFile, propsValue: { bucket: 'files', filePath, file } });
}

afterEach(() => vi.unstubAllGlobals());

test.each([
  ['report.pdf', 'application/pdf'],
  ['photo.png', 'image/png'],
])('PIE-2008 %s is stored as %s', async (name, type) => {
  const requests = fakeSupabase.install();
  await upload({ filePath: name, filename: name });
  expect(requests[0].headers.get('content-type')).toBe(type);
});

describe('PIE-2013 special characters in file names', () => {
  test.each(['Invoice #12.pdf', 'a%20b.pdf'])('%s is refused with a clear error, not cut short', async (filePath) => {
    const requests = fakeSupabase.install();
    await expect(upload({ filePath })).rejects.toThrow(/[#%]/);
    expect(requests).toHaveLength(0);
  });
  test('a ? is kept in the uploaded name', async () => {
    const requests = fakeSupabase.install();
    await upload({ filePath: 'what?.pdf' });
    expect(decodeURIComponent(requests[0].url.pathname)).toMatch(/\/what\?\.pdf$/);
  });
  test.each([
    ['Create Temporary File Link', createSignedUrl],
    ['Download File', downloadFile],
  ])('%s asks for the whole name', async (_name, step) => {
    const requests = fakeSupabase.install();
    await fakeSupabase.run({ step, propsValue: { bucket: 'files', path: 'what?.pdf' } });
    expect(decodeURIComponent(requests[0].url.pathname)).toMatch(/\/what\?\.pdf$/);
  });
});

describe('PIE-2015 private buckets', () => {
  test('the stored path is returned', async () => {
    fakeSupabase.install();
    expect(await upload({ filePath: 'folder/report.pdf' })).toMatchObject({ path: 'folder/report.pdf' });
  });
  test('the step points to Create Temporary File Link', () => {
    expect(`${uploadFile.description} ${JSON.stringify(uploadFile.outputSchema)}`).toMatch(/Create Temporary File Link/);
  });
});
