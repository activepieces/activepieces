import { createPrivateKey, KeyObject, X509Certificate } from 'node:crypto';

function parsePrivateKey(value: string): KeyObject {
  const input = unescapeLineBreaks(value);

  if (!input) {
    throw new Error('Private Key is required.');
  }

  if (input.includes('ENCRYPTED PRIVATE KEY') || ENCRYPTED_PEM_HEADER.test(input)) {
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
  return parseCertificate(value)?.raw.toString('base64');
}

function normalizeCertificateForKey({
  value,
  privateKey,
}: {
  value: string | undefined;
  privateKey: KeyObject;
}): string | undefined {
  const certificate = parseCertificate(value);

  if (certificate === undefined) {
    return undefined;
  }

  if (!certificateMatchesKey({ certificate, privateKey })) {
    throw new Error(CERTIFICATE_KEY_MISMATCH_MESSAGE);
  }

  return certificate.raw.toString('base64');
}

function certificateMatchesKey({
  certificate,
  privateKey,
}: {
  certificate: X509Certificate;
  privateKey: KeyObject;
}): boolean {
  try {
    return certificate.checkPrivateKey(privateKey);
  } catch {
    return false;
  }
}

function parseCertificate(value: string | undefined): X509Certificate | undefined {
  const input = unescapeLineBreaks(value ?? '');

  if (!input) {
    return undefined;
  }

  if (input.includes('PRIVATE KEY')) {
    throw new Error(PRIVATE_KEY_IN_CERTIFICATE_MESSAGE);
  }

  const pemBlock = PEM_CERTIFICATE_BLOCK.exec(input);
  const body = (pemBlock ? pemBlock[1] : input).replace(/\s+/g, '');

  if (isDecodedKeyExport(body)) {
    throw new Error(PRIVATE_KEY_IN_CERTIFICATE_MESSAGE);
  }

  if (!BASE64.test(body)) {
    throw new Error(INVALID_CERTIFICATE_MESSAGE);
  }

  const certificate = readCertificate(Buffer.from(body, 'base64'));

  if (certificate === null) {
    throw new Error(
      looksLikePrivateKey(body) ? PRIVATE_KEY_IN_CERTIFICATE_MESSAGE : INVALID_CERTIFICATE_MESSAGE,
    );
  }

  return certificate;
}

function isDecodedKeyExport(body: string): boolean {
  const separator = body.indexOf('###');
  if (separator <= 0) {
    return false;
  }
  const key = body.slice(0, separator);
  return BASE64.test(key) && looksLikePrivateKey(key);
}

function unescapeLineBreaks(value: string): string {
  return value.trim().replace(/\\r\\n|\\n|\\r/g, '\n');
}

function readCertificate(der: Buffer): X509Certificate | null {
  try {
    return new X509Certificate(der);
  } catch {
    return null;
  }
}

function looksLikePrivateKey(base64: string): boolean {
  if (loadDerKey(base64) !== null) {
    return true;
  }
  const exported = unwrapSuccessFactorsExport(base64);
  return exported !== null && loadDerKey(exported) !== null;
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
  const separator = input.indexOf('###');
  const base64 = (separator > 0 ? input.slice(0, separator) : input).replace(/\s+/g, '');

  if (!BASE64.test(base64)) {
    throw new Error(INVALID_KEY_MESSAGE);
  }

  const whole = loadDerKey(base64);
  if (whole !== null) {
    return whole;
  }

  const exported = unwrapSuccessFactorsExport(base64);
  const unwrapped = exported === null ? null : loadDerKey(exported);
  if (unwrapped !== null) {
    return unwrapped;
  }

  throw new Error(INVALID_KEY_MESSAGE);
}

function loadDerKey(base64: string): KeyObject | null {
  const der = Buffer.from(base64, 'base64');
  for (const type of DER_KEY_TYPES) {
    try {
      return createPrivateKey({ key: der, format: 'der', type });
    } catch {
      continue;
    }
  }
  return null;
}

function unwrapSuccessFactorsExport(base64: string): string | null {
  const decoded = Buffer.from(base64, 'base64').toString('utf8');
  const separator = decoded.indexOf('###');

  if (separator <= 0) {
    return null;
  }

  const key = decoded.slice(0, separator).replace(/\s+/g, '');
  return BASE64.test(key) ? key : null;
}

const PEM_PRIVATE_KEY_BLOCK =
  /-----BEGIN ((?:RSA )?PRIVATE KEY)-----([\s\S]*?)-----END \1-----/;

const PEM_CERTIFICATE_BLOCK =
  /-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/;

const ENCRYPTED_PEM_HEADER = /Proc-Type:\s*4\s*,\s*ENCRYPTED/i;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const DER_KEY_TYPES = ['pkcs8', 'pkcs1'] as const;

const INVALID_KEY_MESSAGE =
  'Private Key is not a valid RSA private key. Paste the PEM key (-----BEGIN PRIVATE KEY----- ... -----END PRIVATE KEY-----) or the Base64 private key that SAP SuccessFactors generated for the OAuth client.';

const INVALID_CERTIFICATE_MESSAGE =
  'X.509 Certificate is not a valid X.509 certificate. Paste the certificate registered for the OAuth client (-----BEGIN CERTIFICATE----- ... -----END CERTIFICATE-----) or its Base64 body, or leave the field empty.';

const PRIVATE_KEY_IN_CERTIFICATE_MESSAGE =
  'X.509 Certificate looks like a private key. Put the private key only in the Private Key field, and paste the certificate (-----BEGIN CERTIFICATE----- ... -----END CERTIFICATE-----) here, or leave this field empty.';

const CERTIFICATE_KEY_MISMATCH_MESSAGE =
  'X.509 Certificate does not belong to the Private Key. Paste the certificate registered for the OAuth client that was issued for this private key, or leave the field empty.';

export const successFactorsKeys = {
  parsePrivateKey,
  normalizeCertificate,
  normalizeCertificateForKey,
};
