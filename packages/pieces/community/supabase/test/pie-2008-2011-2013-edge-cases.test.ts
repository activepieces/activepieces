import { afterEach, describe, expect, test, vi } from 'vitest';
import { createSignedUrl } from '../src/lib/actions/create-signed-url';
import { deleteFile } from '../src/lib/actions/delete-file';
import { downloadFile } from '../src/lib/actions/download-file';
import { uploadFile } from '../src/lib/actions/upload-file';
import { storagePath } from '../src/lib/common/storage-path';
import { newRow } from '../src/lib/triggers/new-row';
import { fakeSupabase } from './helpers/fake-supabase';

function upload(filePath: string) {
  const file = { filename: 'report.pdf', extension: 'pdf', base64: Buffer.from('data').toString('base64') };
  return fakeSupabase.run({ step: uploadFile, propsValue: { bucket: 'files', filePath, file } });
}

function deliver({ event, schema }: { event: object; schema?: string }) {
  return fakeSupabase.run({
    step: newRow,
    propsValue: { table_name: 'customers', schema },
    extra: { payload: { body: { type: 'INSERT', table: 'customers', record: { id: 1 }, ...event } } },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('PIE-2008 content type', () => {
  test.each([
    [{ filename: 'PHOTO.JPG', filePath: 'x' }, 'image/jpeg'],
    [{ filename: 'download', extension: 'png', filePath: 'x' }, 'image/png'],
    [{ filename: 'download', filePath: 'folder/report.pdf' }, 'application/pdf'],
    [{ filename: 'data.unknown', filePath: 'v1.2/data' }, 'application/octet-stream'],
  ])('%o is %s', (input, expected) => {
    expect(storagePath.contentType(input)).toBe(expected);
  });
});

describe('PIE-2013 paths', () => {
  test('spaces and accents are encoded once in the request and the public link', async () => {
    const requests = fakeSupabase.install();
    const output = await upload('/my folder//été.pdf');
    expect(requests[0].url.pathname).toBe('/storage/v1/object/files/my%20folder/%C3%A9t%C3%A9.pdf');
    expect(output).toEqual({
      publicUrl: `${fakeSupabase.PROJECT_URL}/storage/v1/object/public/files/my%20folder/%C3%A9t%C3%A9.pdf`,
      path: 'my folder/été.pdf',
    });
  });
  test('a ? does not cut the public link short', async () => {
    fakeSupabase.install();
    expect(await upload('what?.pdf')).toMatchObject({ publicUrl: expect.stringMatching(/\/files\/what%3F\.pdf$/) });
  });
  test('a ? does not cut the temporary link short', async () => {
    fakeSupabase.install();
    const output = await fakeSupabase.run({ step: createSignedUrl, propsValue: { bucket: 'files', path: 'a b?.pdf' } });
    expect(output).toEqual({
      signedUrl: `${fakeSupabase.PROJECT_URL}/storage/v1/object/sign/files/a%20b%3F.pdf?token=t`,
    });
  });
  test.each([
    ['a%20b.pdf', '/a%20b.pdf'],
    ['100%.pdf', '/100%25.pdf'],
    ['Invoice #12.pdf', '/Invoice%20%2312.pdf'],
  ])('download of %s asks for %s', async (path, expected) => {
    const requests = fakeSupabase.install();
    await fakeSupabase.run({ step: downloadFile, propsValue: { bucket: 'files', path } });
    expect(requests[0].url.pathname.endsWith(expected)).toBe(true);
  });
  test('delete sends the name unchanged, because it travels in the body', async () => {
    const send = vi.fn(async (_url: string, _init: RequestInit) => Response.json([{ name: 'what? 1.pdf' }]));
    vi.stubGlobal('fetch', send);
    await fakeSupabase.run({ step: deleteFile, propsValue: { bucket: 'files', paths: ['what? 1.pdf'] } });
    expect(JSON.parse(String(send.mock.calls[0][1].body))).toEqual({ prefixes: ['what? 1.pdf'] });
  });
});

describe('PIE-2011 New Row', () => {
  test.each([undefined, '', ' '])('a blank saved schema (%o) means public', async (schema) => {
    expect(await deliver({ event: { schema: 'public' }, schema })).toHaveLength(1);
    expect(await deliver({ event: { schema: 'archive' }, schema })).toEqual([]);
  });
  test('fires for a chosen schema other than public', async () => {
    expect(await deliver({ event: { schema: 'sales' }, schema: 'sales' })).toHaveLength(1);
  });
  test('an update of another table is ignored without an error', async () => {
    expect(await deliver({ event: { type: 'UPDATE', table: 'orders', schema: 'public' } })).toEqual([]);
  });
  test('an update of the chosen table is still reported as a wrong setup', async () => {
    await expect(deliver({ event: { type: 'UPDATE', schema: 'public' } })).rejects.toThrow(/Expected INSERT/);
  });
});
