import { createHash } from 'crypto';
import { isNil, tryCatch } from '@activepieces/pieces-framework';
import Client from 'ssh2-sftp-client';
import { ServerHostKeyAlgorithm } from 'ssh2';
import { Client as FTPClient } from 'basic-ftp';

export async function getProtocolBackwardCompatibility(protocol: string | undefined) {
  if (isNil(protocol)) {
    return 'sftp';
  }
  const normalizedProtocol = protocol.trim().toLowerCase();
  if (!SUPPORTED_PROTOCOLS.includes(normalizedProtocol)) {
    throw new Error(`Unsupported protocol "${protocol}". Use sftp, ftp or ftps.`);
  }
  return normalizedProtocol;
}

export async function getClient<T extends Client | FTPClient>(auth: { protocol: string | undefined, host: string, port: number, allow_unauthorized_certificates: boolean | undefined, allow_anonymous_login: boolean | undefined, username: string, password: string | undefined, privateKey: string | undefined, algorithm: ServerHostKeyAlgorithm[] | string[] | undefined, hostKeyFingerprint?: string | undefined, implicit_tls?: boolean | undefined }): Promise<T> {
  const { protocol, host, port, allow_unauthorized_certificates, allow_anonymous_login, username, password, privateKey, algorithm, hostKeyFingerprint, implicit_tls } = auth;
  const protocolBackwardCompatibility = await getProtocolBackwardCompatibility(protocol);
  if (protocolBackwardCompatibility === 'sftp') {
    const sftp = new Client();
    const hostKeyCheck = createHostKeyCheck(normalizeFingerprint(hostKeyFingerprint));

    const processedKey = isNil(privateKey) ? '' : normalizePrivateKey(privateKey);
    if (processedKey !== '') {
      const connectOptions: Client.ConnectOptions = {
        host,
        port,
        username,
        privateKey: processedKey,
        timeout: 10000,
        hostVerifier: hostKeyCheck.hostVerifier,
      };
      if (password) {
        connectOptions.passphrase = password;
      }
      if (algorithm && algorithm.length > 0) {
        connectOptions.algorithms = {
          serverHostKey: algorithm as ServerHostKeyAlgorithm[]
        };
      }
      await connectSftp({ sftp, options: connectOptions, hostKeyCheck });
    }
    else if (password) {
      await connectSftp({
        sftp,
        options: {
          host,
          port,
          username,
          password,
          timeout: 10000,
          hostVerifier: hostKeyCheck.hostVerifier,
        },
        hostKeyCheck,
      });
    }
    else {
      throw new Error('Either password or private key must be provided for non-anonymous authentication.');
    }

    return sftp as T;
  } else {
    const ftpClient = new FTPClient(undefined, { allowSeparateTransferHost: true });
    const { error } = await tryCatch(() => ftpClient.access({
      host,
      port,
      user: username,
      password,
      secure: ftpSecureMode({ protocol: protocolBackwardCompatibility, implicitTls: implicit_tls }),
      secureOptions: {
        rejectUnauthorized: !(allow_unauthorized_certificates ?? false),
      }
    }));
    if (error) {
      ftpClient.close();
      throw error;
    }
    return ftpClient as T;
  }
}

export async function endClient(client: Client | FTPClient, protocol: string | undefined) {
  const protocolBackwardCompatibility = await getProtocolBackwardCompatibility(protocol);
  if (protocolBackwardCompatibility === 'sftp') {
    await (client as Client).end();
  } else {
    (client as FTPClient).close();
  }
}

function normalizePrivateKey(privateKey: string): string {
  const processedKey = privateKey
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (processedKey.includes('\n') || !processedKey.match(/-----BEGIN [A-Z0-9 ]+ KEY-----.*-----END [A-Z0-9 ]+ KEY-----/)) {
    return processedKey;
  }

  const withHeaderBreaks = processedKey
    .replace(/(-----BEGIN [A-Z0-9 ]+ KEY-----)\s+/, '$1\n')
    .replace(/(Proc-Type:\s*\S+)\s+/, '$1\n')
    .replace(/(DEK-Info:\s*\S+)\s+/, '$1\n\n')
    .replace(/\s+(-----END [A-Z0-9 ]+ KEY-----)/, '\n$1');

  const beginMatch = withHeaderBreaks.match(/(-----BEGIN [A-Z0-9 ]+ KEY-----\n(?:Proc-Type:[^\n]+\n)?(?:DEK-Info:[^\n]+\n\n)?)/);
  const endMatch = withHeaderBreaks.match(/(\n-----END [A-Z0-9 ]+ KEY-----)/);
  if (!beginMatch || !endMatch) {
    return withHeaderBreaks;
  }
  const header = beginMatch[1];
  const footer = endMatch[1];
  const base64Content = withHeaderBreaks
    .replace(header, '')
    .replace(footer, '')
    .replace(/\s+/g, '');
  const lines = base64Content.match(/.{1,64}/g) || [];
  return header + lines.join('\n') + footer;
}

function ftpSecureMode({ protocol, implicitTls }: { protocol: string; implicitTls: boolean | undefined }): boolean | 'implicit' {
  if (protocol !== 'ftps') {
    return false;
  }
  return implicitTls ? 'implicit' : true;
}

function normalizeFingerprint(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (isNil(trimmed) || trimmed === '') {
    return null;
  }
  const sha256Part = trimmed.match(/SHA256:([A-Za-z0-9+/]+)/i);
  const lastToken = trimmed.split(/\s+/).pop() ?? trimmed;
  const hash = (isNil(sha256Part) ? lastToken : sha256Part[1]).replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]{43}$/.test(hash)) {
    throw new Error(`Host Key Fingerprint "${trimmed}" is not a SHA256 fingerprint. Use the SHA256:... value from ssh-keygen -lf, for example SHA256:G5cBbPOyVrB9ekWNUAf648O5B7e1n6q6PzqOCBR4KoI.`);
  }
  return `SHA256:${hash}`;
}

function fingerprintOf(key: Buffer): string {
  return `SHA256:${createHash('sha256').update(key).digest('base64').replace(/=+$/, '')}`;
}

function createHostKeyCheck(expected: string | null): HostKeyCheck {
  if (isNil(expected)) {
    return { hostVerifier: undefined, mismatch: () => null };
  }
  let presented: string | null = null;
  return {
    hostVerifier: (key: Buffer) => {
      presented = fingerprintOf(key);
      return presented === expected;
    },
    mismatch: () => (isNil(presented) || presented === expected ? null : { presented, expected }),
  };
}

async function connectSftp({ sftp, options, hostKeyCheck }: { sftp: Client; options: Client.ConnectOptions; hostKeyCheck: HostKeyCheck }): Promise<void> {
  const { error } = await tryCatch(() => sftp.connect(options));
  if (isNil(error)) {
    return;
  }
  const mismatch = hostKeyCheck.mismatch();
  if (isNil(mismatch)) {
    throw error;
  }
  throw new Error(`Host key check failed: the server presented ${mismatch.presented}, but this connection expects ${mismatch.expected}. No password, key or file was sent to the server. If the server's host key changed on purpose, update Host Key Fingerprint on the connection.`);
}

const SUPPORTED_PROTOCOLS: string[] = ['sftp', 'ftp', 'ftps'];

type HostKeyCheck = {
  hostVerifier: ((key: Buffer) => boolean) | undefined;
  mismatch: () => { presented: string; expected: string } | null;
};
