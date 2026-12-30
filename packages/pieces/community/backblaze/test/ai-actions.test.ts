import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionContext, FakeBucket, S3Call, sdkError, uploaded } from './fake-bucket';

const s3 = vi.hoisted(() => ({ handle: vi.fn() }));

vi.mock('@aws-sdk/client-s3', async (importOriginal) => {
  const send = (method: string) => (input: Record<string, unknown>) => s3.handle({ method, input });
  return {
    ...(await importOriginal<object>()),
    S3: class {
      listObjectsV2 = send('listObjectsV2');
      headObject = send('headObject');
      getObject = send('getObject');
      copyObject = send('copyObject');
      putObject = send('putObject');
      deleteObject = send('deleteObject');
    },
  };
});

import '../src/index';
import { backblazeAiCommon } from '../src/lib/actions/ai/ai-common';
import { backblazeCopyFileAi } from '../src/lib/actions/ai/copy-file';
import { backblazeDeleteFileAi } from '../src/lib/actions/ai/delete-file';
import { backblazeGetFileMetadataAi } from '../src/lib/actions/ai/get-file-metadata';
import { backblazeListFilesAi } from '../src/lib/actions/ai/list-files';
import { backblazeReadFileAi } from '../src/lib/actions/ai/read-file';
import { backblazeUploadFileAi } from '../src/lib/actions/ai/upload-file';

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const POWERPOINT = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

let bucket: FakeBucket;

beforeEach(() => {
  bucket = new FakeBucket();
  bucket.objects = [uploaded({ key: 'taken.csv', at: '2026-01-01T10:00:00Z' })];
  s3.handle.mockImplementation((call: S3Call) => bucket.handle(call));
});

describe('Upload File', () => {
  const upload = (input: { key: string; textContent: string; overwrite?: boolean }) =>
    backblazeUploadFileAi.run(
      actionContext({ propsValue: { file: undefined, contentType: undefined, overwrite: false, ...input } }),
    );

  it('writes to a free key', async () => {
    expect(await upload({ key: 'dir/new.csv', textContent: 'a,b' })).toEqual({
      key: 'dir/new.csv',
      etag: '"put"',
      versionId: 'v3',
      size: 3,
      contentType: 'text/plain; charset=utf-8',
    });
    expect(bucket.sent('putObject')).toEqual([
      { Bucket: 'demo-bucket', Key: 'dir/new.csv', Body: Buffer.from('a,b'), ContentType: 'text/plain; charset=utf-8' },
    ]);
  });

  it('writes nothing when the key is taken and Overwrite is off', async () => {
    await expect(upload({ key: 'taken.csv', textContent: 'x' })).rejects.toThrow('already exists at "taken.csv"');
    expect(bucket.sent('putObject')).toEqual([]);
  });

  it('replaces the file when Overwrite is on', async () => {
    await upload({ key: 'taken.csv', textContent: 'x', overwrite: true });
    expect(bucket.sent('putObject')).toHaveLength(1);
  });

  it('writes nothing when the check for an existing file fails', async () => {
    bucket.failWith = { headObject: sdkError({ name: 'AccessDenied', status: 403 }) };
    await expect(upload({ key: 'new.csv', textContent: 'x' })).rejects.toThrow('access denied');
    expect(bucket.sent('putObject')).toEqual([]);
  });

  it('needs a file or text', async () => {
    await expect(upload({ key: 'new.csv', textContent: '' })).rejects.toThrow('Provide File or Text Content');
  });
});

describe('Copy File', () => {
  const copy = (input: { sourceKey: string; destinationKey: string; overwrite?: boolean }) =>
    backblazeCopyFileAi.run(actionContext({ propsValue: { overwrite: false, ...input } }));

  it('copies to a free key', async () => {
    expect(await copy({ sourceKey: 'a dir/x+y.csv', destinationKey: 'free.csv' })).toEqual({
      sourceKey: 'a dir/x+y.csv',
      destinationKey: 'free.csv',
      etag: '"copy"',
      versionId: 'v2',
    });
    expect(bucket.sent('copyObject')).toEqual([
      { Bucket: 'demo-bucket', Key: 'free.csv', CopySource: 'demo-bucket/a%20dir/x%2By.csv' },
    ]);
  });

  it('copies nothing when the destination is taken and Overwrite is off', async () => {
    await expect(copy({ sourceKey: 'x.csv', destinationKey: 'taken.csv' })).rejects.toThrow('already exists at "taken.csv"');
    expect(bucket.sent('copyObject')).toEqual([]);
  });

  it('copies nothing when the check for an existing file fails', async () => {
    bucket.failWith = { headObject: sdkError({ name: 'AccessDenied', status: 403 }) };
    await expect(copy({ sourceKey: 'x.csv', destinationKey: 'free.csv' })).rejects.toThrow('access denied');
    expect(bucket.sent('copyObject')).toEqual([]);
  });

  it('replaces the destination when Overwrite is on', async () => {
    await copy({ sourceKey: 'x.csv', destinationKey: 'taken.csv', overwrite: true });
    expect(bucket.sent('copyObject')).toHaveLength(1);
  });

  it('refuses to copy a file onto itself', async () => {
    await expect(copy({ sourceKey: 'x.csv', destinationKey: 'x.csv', overwrite: true })).rejects.toThrow('must be different');
  });

  it('tells a missing file from a missing bucket', async () => {
    bucket.failWith = { copyObject: sdkError({ name: 'NoSuchKey', status: 404 }) };
    await expect(copy({ sourceKey: 'x.csv', destinationKey: 'free.csv' })).rejects.toThrow('file "x.csv" does not exist');
    bucket.failWith = { copyObject: sdkError({ name: 'NoSuchBucket', status: 404 }) };
    await expect(copy({ sourceKey: 'x.csv', destinationKey: 'free.csv' })).rejects.toThrow('bucket was not found');
  });
});

describe('Read File', () => {
  const read = (key: string) => backblazeReadFileAi.run(actionContext({ propsValue: { key } }));

  it('returns the text of a text file', async () => {
    bucket.readBody = { data: Buffer.from('a,b'), contentType: 'text/csv' };
    expect(await read('dir/q1.csv')).toEqual({
      key: 'dir/q1.csv',
      contentType: 'text/csv',
      size: 3,
      content: 'a,b',
      file: 'stored:q1.csv',
    });
  });

  it('returns only the file for a Word document', async () => {
    bucket.readBody = { data: Buffer.from([80, 75, 3, 4]), contentType: WORD };
    expect(await read('letter.docx')).toEqual({
      key: 'letter.docx',
      contentType: WORD,
      size: 4,
      content: null,
      file: 'stored:letter.docx',
    });
  });

  it('stores an Excel file over 1 MB instead of rejecting it as text', async () => {
    bucket.readBody = { data: Buffer.alloc(1024 * 1024 + 1), contentType: EXCEL };
    expect(await read('big.xlsx')).toMatchObject({ content: null, file: 'stored:big.xlsx' });
  });

  it('rejects a text file over 1 MB', async () => {
    bucket.readBody = { data: Buffer.alloc(1024 * 1024 + 1), contentType: 'text/plain' };
    await expect(read('big.txt')).rejects.toThrow('over the 1 MB limit');
  });

  it('says when the file or the bucket is missing', async () => {
    bucket.failWith = { getObject: sdkError({ name: 'NoSuchKey', status: 404 }) };
    await expect(read('gone.txt')).rejects.toThrow('file "gone.txt" does not exist');
    bucket.failWith = { getObject: sdkError({ name: 'NoSuchBucket', status: 404 }) };
    await expect(read('gone.txt')).rejects.toThrow('bucket was not found');
  });
});

describe('List Files, Get File Metadata and Delete File', () => {
  const list = (input: { maxResults?: number; continuationToken?: string }) =>
    backblazeListFilesAi.run(
      actionContext({
        propsValue: {
          prefix: undefined,
          groupByFolder: false,
          maxResults: undefined,
          continuationToken: undefined,
          startAfter: undefined,
          ...input,
        },
      }),
    );

  it('lists one page and gives the token for the next', async () => {
    bucket.objects.push(uploaded({ key: 'two.csv', at: '2026-01-01T10:00:00Z' }));
    expect(await list({ maxResults: 1 })).toMatchObject({
      count: 1,
      isTruncated: true,
      nextContinuationToken: '1',
      files: [{ key: 'taken.csv' }],
    });
    expect(await list({ maxResults: 1, continuationToken: '1' })).toMatchObject({
      isTruncated: false,
      nextContinuationToken: null,
      files: [{ key: 'two.csv' }],
    });
  });

  it('refuses a page size B2 does not accept', async () => {
    await expect(list({ maxResults: 1001 })).rejects.toThrow('1 to 1000');
  });

  it('returns the metadata of a file', async () => {
    expect(await backblazeGetFileMetadataAi.run(actionContext({ propsValue: { key: 'taken.csv' } }))).toEqual({
      key: 'taken.csv',
      size: 5,
      contentType: 'text/csv',
      etag: '"e"',
      lastModified: '1970-01-01T00:00:01.000Z',
      versionId: 'v1',
      metadata: { owner: 'jane' },
    });
  });

  it('says when nothing is at the key', async () => {
    await expect(
      backblazeGetFileMetadataAi.run(actionContext({ propsValue: { key: 'missing.csv' } })),
    ).rejects.toThrow('nothing was found for "missing.csv"');
  });

  it('deletes the exact key', async () => {
    expect(await backblazeDeleteFileAi.run(actionContext({ propsValue: { key: 'taken.csv' } }))).toEqual({
      key: 'taken.csv',
      deleted: true,
      versionId: 'marker',
    });
    expect(bucket.sent('deleteObject')).toEqual([{ Bucket: 'demo-bucket', Key: 'taken.csv' }]);
  });
});

describe('isTextContentType', () => {
  it.each([
    'text/csv',
    'text/html; charset=utf-8',
    'application/json',
    'Application/JSON; charset=utf-8',
    'application/xml',
    'application/x-ndjson',
    'application/x-jsonlines',
    'application/ld+json',
    'image/svg+xml',
  ])('reads %s as text', (type) => {
    expect(backblazeAiCommon.isTextContentType(type)).toBe(true);
  });

  it.each([EXCEL, WORD, POWERPOINT, 'application/pdf', 'image/png', 'application/octet-stream', undefined])(
    'reads %s as a file',
    (type) => {
      expect(backblazeAiCommon.isTextContentType(type)).toBe(false);
    },
  );
});

describe('toActionError', () => {
  it('keeps the SDK name and message for other errors', () => {
    const error = backblazeAiCommon.toActionError({
      error: { name: 'SlowDown', message: 'busy', $metadata: { httpStatusCode: 503 } },
      operation: 'list files',
    });
    expect(error.message).toBe('Backblaze list files failed (SlowDown: busy).');
  });
});
