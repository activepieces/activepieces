import { createPrivateKey, KeyObject } from 'node:crypto';

function parsePrivateKey(value: string): KeyObject {
  const input = value.trim().replace(/\\n/g, '\n');

  if (!input) {
    throw new Error('Private Key is required.');
  }

  if (input.includes('ENCRYPTED PRIVATE KEY')) {
    throw new Error(
      'Private Key is encrypted with a passphrase. Paste an unencrypted PKCS#8 private key.',
    );
  }

  const pemBlock = PEM_PRIVATE_KEY_BLOCK.exec(input);
  const key = pemBlock
    ? loadPemKey({ label: pemBlock[1], body: pemBlock[2] })
    : loadBareKey(input);

  if (key.asymmetricKeyType !== 'rsa') {
    throw new Error(
      'Private Key must be an RSA key. SAP SuccessFactors verifies the SAML assertion with an RSA X.509 certificate.',
    );
  }

  return key;
}

function normalizeCertificate(value: string | undefined): string | undefined {
  const input = value?.trim().replace(/\\n/g, '\n') ?? '';

  if (!input) {
    return undefined;
  }

  const pemBlock = PEM_CERTIFICATE_BLOCK.exec(input);
  const body = (pemBlock ? pemBlock[1] : unwrapSuccessFactorsExport(input))
    .replace(/\s+/g, '');

  if (!BASE64.test(body)) {
    throw new Error(
      'X.509 Certificate must be the Base64 certificate text, with or without the BEGIN/END CERTIFICATE lines.',
    );
  }

  return body;
}

function loadPemKey({ label, body }: { label: string; body: string }): KeyObject {
  const base64 = body.replace(/\s+/g, '');

  if (!BASE64.test(base64)) {
    throw new Error(INVALID_KEY_MESSAGE);
  }

  const pem = [
    `-----BEGIN ${label}-----`,
    ...(base64.match(/.{1,64}/g) ?? []),
    `-----END ${label}-----`,
  ].join('\n');

  try {
    return createPrivateKey({ key: pem, format: 'pem' });
  } catch {
    throw new Error(INVALID_KEY_MESSAGE);
  }
}

function loadBareKey(input: string): KeyObject {
  const base64 = unwrapSuccessFactorsExport(input).replace(/\s+/g, '');

  if (!BASE64.test(base64)) {
    throw new Error(INVALID_KEY_MESSAGE);
  }

  try {
    return createPrivateKey({
      key: Buffer.from(base64, 'base64'),
      format: 'der',
      type: 'pkcs8',
    });
  } catch {
    throw new Error(INVALID_KEY_MESSAGE);
  }
}

function unwrapSuccessFactorsExport(input: string): string {
  const compact = input.replace(/\s+/g, '');

  if (!BASE64.test(compact)) {
    return input;
  }

  const decoded = Buffer.from(compact, 'base64').toString('utf8');
  const separator = decoded.indexOf('###');

  if (separator <= 0) {
    return input;
  }

  return decoded.slice(0, separator);
}

const PEM_PRIVATE_KEY_BLOCK =
  /-----BEGIN ((?:RSA )?PRIVATE KEY)-----([\s\S]*?)-----END \1-----/;

const PEM_CERTIFICATE_BLOCK =
  /-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const INVALID_KEY_MESSAGE =
  'Private Key is not a valid RSA private key. Paste the PEM key (-----BEGIN PRIVATE KEY----- ... -----END PRIVATE KEY-----) or the Base64 private key that SAP SuccessFactors generated for the OAuth client.';

export const successFactorsKeys = {
  parsePrivateKey,
  normalizeCertificate,
};
