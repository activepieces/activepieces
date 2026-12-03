import { createHash } from 'crypto';
import { Server, utils } from 'ssh2';
import { afterEach, describe, expect, test } from 'vitest';
import { AppConnectionType, AppConnectionValueForAuthProperty, createMockActionContext } from '@activepieces/pieces-framework';
import { sftpAuth } from '../src/lib/auth';
import { createFile } from '../src/lib/actions/create-file';

const realServerKey = utils.generateKeyPairSync('ed25519');
const impostorKey = utils.generateKeyPairSync('ed25519');
const userKey = utils.generateKeyPairSync('ed25519');
const realServerRsaKey = utils.generateKeyPairSync('rsa', { bits: 2048 });

const servers: Server[] = [];

describe('SFTP host key check', () => {
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  });

  test('does not send the password or the file to a server whose host key is not the one set on the connection', async () => {
    const impostor = await startSftpServer(impostorKey.private);

    const outcome = await runCreateFile({ port: impostor.port, credentials: { password: 's3cret', hostKeyFingerprint: fingerprint(realServerKey.public) } });

    expect(impostor.passwords).toEqual([]);
    expect(impostor.files).toEqual({});
    expect(outcome).toEqual({ error: expect.stringContaining(`Host denied: the server's host key is ${fingerprint(impostorKey.public)}`) });
  }, 70_000);

  test('does not upload the file over a private key login to a server whose host key is not the one set on the connection', async () => {
    const impostor = await startSftpServer(impostorKey.private);

    const outcome = await runCreateFile({ port: impostor.port, credentials: { privateKey: userKey.private, hostKeyFingerprint: fingerprint(realServerKey.public) } });

    expect(impostor.files).toEqual({});
    expect(outcome).toEqual({ error: expect.stringContaining('Host denied') });
  }, 70_000);

  test('still logs in and uploads when the server shows the host key set on the connection', async () => {
    const server = await startSftpServer(realServerKey.private);

    const outcome = await runCreateFile({ port: server.port, credentials: { password: 's3cret', hostKeyFingerprint: ` ${fingerprint(realServerKey.public)} ` } });

    expect(outcome).toEqual({ result: { status: 'success' } });
    expect(server.passwords).toEqual(['s3cret']);
    expect(server.files).toEqual({ 'outbox/payroll.csv': 'name,iban\nAda,DE89370400440532013000' });
  }, 70_000);

  test('accepts the whole ssh-keygen output, whichever key type the server negotiates', async () => {
    const server = await startSftpServer([realServerKey.private, realServerRsaKey.private]);
    const keygenOutput = [
      `3072 ${fingerprint(realServerRsaKey.public)} 127.0.0.1 (RSA)`,
      `256 SHA256: ${fingerprint(realServerKey.public).slice(7)}= 127.0.0.1 (ED25519)`,
    ].join('\n');

    const rsaOnlyServer = await startSftpServer(realServerRsaKey.private);

    const outcome = await runCreateFile({ port: server.port, credentials: { password: 's3cret', hostKeyFingerprint: keygenOutput } });
    const rsaOutcome = await runCreateFile({ port: rsaOnlyServer.port, credentials: { password: 's3cret', hostKeyFingerprint: keygenOutput } });

    expect(outcome).toEqual({ result: { status: 'success' } });
    expect(rsaOutcome).toEqual({ result: { status: 'success' } });
  }, 70_000);

  test('accepts a bare fingerprint without the SHA256: prefix', async () => {
    const server = await startSftpServer(realServerKey.private);

    const outcome = await runCreateFile({ port: server.port, credentials: { password: 's3cret', hostKeyFingerprint: `${fingerprint(realServerKey.public).slice(7)}=` } });

    expect(outcome).toEqual({ result: { status: 'success' } });
  }, 70_000);

  test('accepts fingerprints separated by commas or wrapped in quotes', async () => {
    const server = await startSftpServer(realServerKey.private);

    const outcome = await runCreateFile({ port: server.port, credentials: { password: 's3cret', hostKeyFingerprint: `"${fingerprint(realServerRsaKey.public)}","${fingerprint(realServerKey.public)}"` } });

    expect(outcome).toEqual({ result: { status: 'success' } });
  }, 70_000);

  test('refuses a fingerprint it cannot read instead of turning the check off', async () => {
    const server = await startSftpServer(impostorKey.private);

    const outcomes = await Promise.all(['SHA256:', `SHA256:${'ab12'.repeat(16)}`, 'MD5:aa:bb:cc', '""', '-'].map((hostKeyFingerprint) => runCreateFile({ port: server.port, credentials: { password: 's3cret', hostKeyFingerprint } })));

    expect(server.passwords).toEqual([]);
    expect(outcomes).toEqual(outcomes.map(() => ({ error: expect.stringContaining('Host Key Fingerprint must hold SHA256 fingerprints') })));
  }, 70_000);

  test('keeps working without a fingerprint, as before', async () => {
    const server = await startSftpServer(impostorKey.private);

    const outcome = await runCreateFile({ port: server.port, credentials: { password: 's3cret' } });

    expect(outcome).toEqual({ result: { status: 'success' } });
  }, 70_000);
});

async function runCreateFile({ port, credentials }: { port: number; credentials: { password?: string; privateKey?: string; hostKeyFingerprint?: string } }) {
  const auth: AppConnectionValueForAuthProperty<typeof sftpAuth> = {
    type: AppConnectionType.CUSTOM_AUTH,
    props: { protocol: 'sftp', host: '127.0.0.1', port, username: 'ops', allow_unauthorized_certificates: false, allow_anonymous_login: false, algorithm: [], password: credentials.password, privateKey: credentials.privateKey, hostKeyFingerprint: credentials.hostKeyFingerprint },
  };
  const context = {
    ...createMockActionContext<typeof createFile.props>({ propsValue: { fileName: 'outbox/payroll.csv', fileContent: 'name,iban\nAda,DE89370400440532013000' } }),
    auth,
  };
  return createFile.run(context).then(
    (result) => ({ result }),
    (err: Error) => ({ error: err.message }),
  );
}

function fingerprint(publicKey: string): string {
  const parsed = utils.parseKey(publicKey);
  const key = Array.isArray(parsed) ? parsed[0] : parsed;
  if (key instanceof Error) {
    throw key;
  }
  return `SHA256:${createHash('sha256').update(key.getPublicSSH()).digest('base64').replace(/=+$/, '')}`;
}

async function startSftpServer(hostKeys: string | string[]) {
  const seen: { port: number; passwords: string[]; files: Record<string, string> } = { port: 0, passwords: [], files: {} };
  const server = new Server({ hostKeys: Array.isArray(hostKeys) ? hostKeys : [hostKeys] }, (client) => {
    client.on('error', () => undefined);
    client.on('authentication', (ctx) => {
      if (ctx.method === 'password') {
        seen.passwords.push(ctx.password);
        return ctx.accept();
      }
      if (ctx.method === 'publickey') {
        return ctx.accept();
      }
      return ctx.reject(['password', 'publickey']);
    });
    client.on('ready', () => {
      client.on('session', (acceptSession) => {
        const session = acceptSession();
        session.on('sftp', (acceptSftp) => {
          const sftp = acceptSftp();
          const open = new Map<string, string>();
          let nextHandle = 0;
          const fileAttrs = { mode: 0o100644, uid: 0, gid: 0, size: 0, atime: 0, mtime: 0 };
          sftp.on('LSTAT', (reqid) => sftp.attrs(reqid, fileAttrs));
          sftp.on('STAT', (reqid) => sftp.attrs(reqid, fileAttrs));
          sftp.on('FSTAT', (reqid) => sftp.attrs(reqid, fileAttrs));
          sftp.on('OPEN', (reqid, filename) => {
            const handle = Buffer.alloc(4);
            handle.writeUInt32BE(nextHandle++);
            open.set(handle.toString('hex'), filename);
            seen.files[filename] = '';
            sftp.handle(reqid, handle);
          });
          sftp.on('WRITE', (reqid, handle, _offset, data) => {
            const filename = open.get(handle.toString('hex')) ?? '';
            seen.files[filename] += data.toString();
            sftp.status(reqid, utils.sftp.STATUS_CODE.OK);
          });
          sftp.on('CLOSE', (reqid) => sftp.status(reqid, utils.sftp.STATUS_CODE.OK));
        });
      });
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  seen.port = typeof address === 'object' && address !== null ? address.port : 0;
  return seen;
}
