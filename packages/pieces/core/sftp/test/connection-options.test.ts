import { generateKeyPairSync } from 'node:crypto';
import { utils } from 'ssh2';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { getClient } from '../src/lib/common';

const { sftpClient, ftpClient } = vi.hoisted(() => ({
  sftpClient: { connect: vi.fn(), end: vi.fn() },
  ftpClient: { access: vi.fn(), close: vi.fn() },
}));

vi.mock('ssh2-sftp-client', () => ({ default: vi.fn(function () { return sftpClient }) }));
vi.mock('basic-ftp', async (importOriginal) => ({
  ...(await importOriginal<typeof import('basic-ftp')>()),
  Client: vi.fn(function () { return ftpClient }),
}));

const BASE_AUTH = {
  host: 'files.example.com',
  port: 22,
  username: 'pt',
  password: 'secret',
  privateKey: undefined,
  algorithm: undefined,
  allow_unauthorized_certificates: false,
  allow_anonymous_login: false,
};

describe('getClient connection options', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    sftpClient.connect.mockResolvedValue(undefined);
    ftpClient.access.mockResolvedValue(undefined);
  });

  test.each([
    [true, 'implicit'],
    [false, true],
    [undefined, true],
  ])('FTPS with Implicit TLS %j connects with secure %j', async (implicitTls, secure) => {
    await getClient({ ...BASE_AUTH, protocol: 'ftps', port: 990, implicit_tls: implicitTls });

    expect(ftpClient.access).toHaveBeenCalledWith(expect.objectContaining({ secure }));
  });

  test('plain FTP ignores Implicit TLS', async () => {
    await getClient({ ...BASE_AUTH, protocol: 'ftp', implicit_tls: true });

    expect(ftpClient.access).toHaveBeenCalledWith(expect.objectContaining({ secure: false }));
  });

  test.each([[' '], ['\\n'], ['\n\t ']])('SFTP logs in with the password when Private Key is blank (%j)', async (privateKey) => {
    await getClient({ ...BASE_AUTH, protocol: 'sftp', privateKey });

    const options = sftpClient.connect.mock.calls[0][0];
    expect(options).toEqual(expect.objectContaining({ password: 'secret' }));
    expect(options).not.toHaveProperty('privateKey');
    expect(options).not.toHaveProperty('passphrase');
  });

  test('SFTP with a blank Private Key and no password fails without connecting', async () => {
    await expect(getClient({ ...BASE_AUTH, protocol: 'sftp', password: undefined, privateKey: ' ' })).rejects.toThrow(
      'Either password or private key must be provided.',
    );
    expect(sftpClient.connect).not.toHaveBeenCalled();
  });

  test('SFTP password login adds the Host Key Algorithm picks to the defaults', async () => {
    await getClient({ ...BASE_AUTH, protocol: 'sftp', algorithm: ['ssh-dss'] });

    expect(sftpClient.connect.mock.calls[0][0]).toEqual(expect.objectContaining({ algorithms: { serverHostKey: { append: ['ssh-dss'], prepend: [], remove: [] } } }));
  });

  test('SFTP private key login offers only the Host Key Algorithm picks', async () => {
    await getClient({ ...BASE_AUTH, protocol: 'sftp', algorithm: ['ssh-dss'], password: undefined, privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n-----END OPENSSH PRIVATE KEY-----' });

    expect(sftpClient.connect.mock.calls[0][0]).toEqual(expect.objectContaining({ algorithms: { serverHostKey: ['ssh-dss'] } }));
  });

  test.each([
    ['newlines turned into spaces', '-----BEGIN OPENSSH PRIVATE KEY----- AAAA BBBB -----END OPENSSH PRIVATE KEY-----'],
    ['newlines stripped', '-----BEGIN OPENSSH PRIVATE KEY-----AAAABBBB-----END OPENSSH PRIVATE KEY-----'],
  ])('SFTP re-wraps a private key pasted on one line (%s)', async (_case, privateKey) => {
    await getClient({ ...BASE_AUTH, protocol: 'sftp', password: undefined, privateKey });

    expect(sftpClient.connect.mock.calls[0][0].privateKey).toBe('-----BEGIN OPENSSH PRIVATE KEY-----\nAAAABBBB\n-----END OPENSSH PRIVATE KEY-----');
  });

  test.each([['aes-128-cbc'], ['des-ede3-cbc']])('SFTP re-wraps a %s encrypted PEM key pasted with its newlines stripped', async (cipher) => {
    const { privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs1', format: 'pem', cipher, passphrase: 'passw0rd' },
      publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
    });

    await getClient({ ...BASE_AUTH, protocol: 'sftp', password: 'passw0rd', privateKey: privateKey.replace(/\n/g, '') });

    expect(utils.parseKey(sftpClient.connect.mock.calls[0][0].privateKey, 'passw0rd')).not.toBeInstanceOf(Error);
  });
});
