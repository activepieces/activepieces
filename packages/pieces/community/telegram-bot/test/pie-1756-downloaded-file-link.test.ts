import { createMockActionContext } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { action, BOT_TOKEN, run, stubTelegram } from './helpers';

const LINK = 'https://ap.example/files/1';

const getFile = async ({ name, download, filePath = 'photos/a.jpg' }: GetFileParams) => {
  stubTelegram(({ url }) =>
    url.endsWith('/getFile')
      ? { body: { ok: true, result: { file_id: 'f', file_path: filePath } } }
      : { body: new Uint8Array([1, 2]) }
  );
  const written: WrittenFile[] = [];
  const write = async (file: WrittenFile) => {
    written.push(file);
    return LINK;
  };
  const { files } = createMockActionContext({ propsValue: {} });
  const output = await run({
    name,
    props: { file_id: 'f', download },
    extra: { files: { ...files, write } },
  });
  return { output, written };
};

afterEach(() => vi.unstubAllGlobals());

describe.each(['get_file', 'telegram_get_file'])('PIE-1756 %s', (name) => {
  test.each([false, undefined])('without download (%s) nothing is stored', async (download) => {
    const { output, written } = await getFile({ name, download });
    expect(written).toEqual([]);
    expect(output).toEqual({ file_info: { file_id: 'f', file_path: 'photos/a.jpg' } });
  });

  test('with download it returns a link, and keeps the base64 value', async () => {
    const { output, written } = await getFile({ name, download: true });
    expect(output).toEqual({
      file_info: { file_id: 'f', file_path: 'photos/a.jpg' },
      file: LINK,
      file_content_base64: 'AQI=',
    });
    expect(written).toEqual([{ fileName: 'a.jpg', data: Buffer.from([1, 2]) }]);
    expect(JSON.stringify(output).includes(BOT_TOKEN)).toBe(false);
  });

  test('a path without a folder keeps its name', async () => {
    const { written } = await getFile({ name, download: true, filePath: 'a.jpg' });
    expect(written[0].fileName).toBe('a.jpg');
  });

  test('a missing path returns the details only', async () => {
    const { output, written } = await getFile({ name, download: true, filePath: '' });
    expect(written).toEqual([]);
    expect(output).toEqual({ file_info: { file_id: 'f', file_path: '' } });
  });

  test('the output schema shows the link', () => {
    expect(action(name).outputSchema?.fields).toContainEqual({
      key: 'file',
      label: 'File',
      value: 'file',
      format: 'url',
    });
  });
});

type WrittenFile = { fileName: string; data: Buffer };

type GetFileParams = {
  name: string;
  download?: boolean;
  filePath?: string;
};
