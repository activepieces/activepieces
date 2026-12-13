import { createMockActionContext } from '@activepieces/pieces-framework';
import { FileType } from 'basic-ftp';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { listFolderContentsAction } from '../src/lib/actions/list-files';
import { sftpAuth } from '../src/lib/auth';
import { getProtocolBackwardCompatibility } from '../src/lib/common';

const { ftpClient } = vi.hoisted(() => ({
  ftpClient: { access: vi.fn(), list: vi.fn(), close: vi.fn() },
}));

vi.mock('ssh2-sftp-client', () => ({ default: vi.fn() }));
vi.mock('basic-ftp', async (importOriginal) => ({
  ...(await importOriginal<typeof import('basic-ftp')>()),
  Client: vi.fn(function () { return ftpClient }),
}));

const BASE_AUTH = {
  host: 'ftp.example.com',
  port: 21,
  username: 'pt',
  password: 'secret',
  privateKey: undefined,
  algorithm: undefined,
  allow_unauthorized_certificates: false,
  allow_anonymous_login: false,
};

describe('getProtocolBackwardCompatibility', () => {
  test.each([
    [undefined, 'sftp'],
    ['sftp', 'sftp'],
    ['ftp', 'ftp'],
    ['ftps', 'ftps'],
    ['FTPS', 'ftps'],
    [' Ftp ', 'ftp'],
  ])('maps %j to %s', async (protocol, expected) => {
    await expect(getProtocolBackwardCompatibility(protocol)).resolves.toBe(expected);
  });

  test.each([[''], ['scp'], ['ftpes']])('rejects %j instead of falling back to plain FTP', async (protocol) => {
    await expect(getProtocolBackwardCompatibility(protocol)).rejects.toThrow('Unsupported protocol');
  });
});

describe('connection validation', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    ftpClient.access.mockResolvedValue(undefined);
  });

  test('rejects an unknown protocol without logging in', async () => {
    const result = await sftpAuth.validate?.({ auth: { ...BASE_AUTH, protocol: 'bogus' }, server: { apiUrl: '', publicUrl: '' } });

    expect(result).toEqual({ valid: false, error: 'Unsupported protocol "bogus". Use sftp, ftp or ftps.' });
    expect(ftpClient.access).not.toHaveBeenCalled();
  });

  test('connects with TLS when the protocol is FTPS in capitals', async () => {
    const result = await sftpAuth.validate?.({ auth: { ...BASE_AUTH, protocol: 'FTPS' }, server: { apiUrl: '', publicUrl: '' } });

    expect(result).toEqual({ valid: true });
    expect(ftpClient.access).toHaveBeenCalledWith(expect.objectContaining({ secure: true }));
  });
});

describe('List Folder Contents over FTP', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    ftpClient.access.mockResolvedValue(undefined);
  });

  test('labels files as "-" and folders as "d"', async () => {
    ftpClient.list.mockResolvedValue([
      { name: 'file.txt', type: FileType.File, size: 3, permissions: undefined, modifiedAt: undefined },
      { name: 'subfolder', type: FileType.Directory, size: 0, permissions: undefined, modifiedAt: undefined },
    ]);

    const result = await listFolderContentsAction.run({
      ...createMockActionContext<typeof listFolderContentsAction.props>({ propsValue: { directoryPath: '/pt_list' } }),
      auth: { type: 'CUSTOM_AUTH', props: { ...BASE_AUTH, protocol: 'ftp' } },
    });

    expect(result).toEqual({
      status: 'success',
      contents: [
        expect.objectContaining({ name: 'file.txt', type: '-' }),
        expect.objectContaining({ name: 'subfolder', type: 'd' }),
      ],
    });
  });
});
