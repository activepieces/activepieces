import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { successFactorsKeys } from '../src/lib/common/private-key';
import { testHelpers } from './helpers';

const keys = testHelpers.createRsaKeyPair();

describe('successFactorsKeys.parsePrivateKey', () => {
  it('loads a multi-line PKCS#8 PEM key', () => {
    expect(successFactorsKeys.parsePrivateKey(keys.privateKeyPkcs8Pem).asymmetricKeyType).toBe('rsa');
  });

  it('loads a PEM key whose line breaks were lost when pasted into a single-line field', () => {
    const singleLine = keys.privateKeyPkcs8Pem.replace(/\n/g, '');
    expect(successFactorsKeys.parsePrivateKey(singleLine).asymmetricKeyType).toBe('rsa');
  });

  it('loads a PEM key with escaped \\n sequences', () => {
    const escaped = keys.privateKeyPkcs8Pem.replace(/\n/g, '\\n');
    expect(successFactorsKeys.parsePrivateKey(escaped).asymmetricKeyType).toBe('rsa');
  });

  it('loads a PKCS#1 RSA PEM key', () => {
    expect(successFactorsKeys.parsePrivateKey(keys.privateKeyPkcs1Pem).asymmetricKeyType).toBe('rsa');
  });

  it('loads a bare Base64 PKCS#8 key without BEGIN/END lines', () => {
    expect(successFactorsKeys.parsePrivateKey(keys.privateKeyDerBase64).asymmetricKeyType).toBe('rsa');
  });

  it('loads the Base64 "key###suffix" export that SuccessFactors produces for generated certificates', () => {
    const exported = Buffer.from(`${keys.privateKeyDerBase64}###ACME`, 'utf8').toString('base64');
    expect(successFactorsKeys.parsePrivateKey(exported).asymmetricKeyType).toBe('rsa');
  });

  it('loads the decoded "key###suffix" export with the suffix still on', () => {
    expect(successFactorsKeys.parsePrivateKey(`${keys.privateKeyDerBase64}###ACME`).asymmetricKeyType).toBe('rsa');
  });

  it('loads a PEM key with escaped \\r\\n sequences', () => {
    const escaped = keys.privateKeyPkcs8Pem.replace(/\n/g, '\\r\\n');
    expect(successFactorsKeys.parsePrivateKey(escaped).asymmetricKeyType).toBe('rsa');
  });

  it('loads a PEM key with escaped \\r sequences', () => {
    const escaped = keys.privateKeyPkcs1Pem.replace(/\n/g, '\\r');
    expect(successFactorsKeys.parsePrivateKey(escaped).asymmetricKeyType).toBe('rsa');
  });

  it('loads a bare Base64 PKCS#1 key without BEGIN/END lines', () => {
    const bare = keys.privateKeyPkcs1Pem.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
    expect(successFactorsKeys.parsePrivateKey(bare).asymmetricKeyType).toBe('rsa');
  });

  it('loads a bare key whole before trying the key###suffix unwrap, even when its DER bytes contain ###', () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicExponent: 0x232323 });
    const der = privateKey.export({ format: 'der', type: 'pkcs8' });
    expect(der.toString('utf8').indexOf('###')).toBeGreaterThan(0);
    const base64 = der.toString('base64');
    expect(successFactorsKeys.parsePrivateKey(base64).export({ format: 'der', type: 'pkcs8' }).toString('base64')).toBe(base64);
  });

  it('rejects an encrypted PKCS#1 PEM (Proc-Type: 4,ENCRYPTED) with the passphrase message', () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const encrypted = privateKey.export({ format: 'pem', type: 'pkcs1', cipher: 'aes-256-cbc', passphrase: 'secret' }).toString();
    expect(encrypted).toContain('Proc-Type: 4,ENCRYPTED');
    expect(() => successFactorsKeys.parsePrivateKey(encrypted)).toThrow('encrypted with a passphrase');
  });

  it('rejects an encrypted private key with a clear message', () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const encrypted = privateKey.export({ format: 'pem', type: 'pkcs8', cipher: 'aes-256-cbc', passphrase: 'secret' }).toString();
    expect(() => successFactorsKeys.parsePrivateKey(encrypted)).toThrow('encrypted');
  });

  it('rejects a non-RSA key', () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
    expect(() => successFactorsKeys.parsePrivateKey(pem)).toThrow('must be an RSA key');
  });

  it.each(['', '   ', 'not a key', '-----BEGIN PRIVATE KEY-----abc-----END PRIVATE KEY-----'])(
    'rejects invalid input %j without echoing it',
    (value) => {
      expect(() => successFactorsKeys.parsePrivateKey(value)).toThrow(/Private Key/);
    },
  );

  it('does not include key material in its error message', () => {
    const broken = keys.privateKeyPkcs8Pem.replace('MII', 'XXX');
    try {
      successFactorsKeys.parsePrivateKey(broken);
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain(keys.privateKeyDerBase64.slice(20, 60));
    }
  });
});

describe('successFactorsKeys.normalizeCertificate', () => {
  const certificateBody = testHelpers.TEST_CERTIFICATE_PEM.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');

  it('returns undefined when no certificate is given', () => {
    expect(successFactorsKeys.normalizeCertificate(undefined)).toBeUndefined();
    expect(successFactorsKeys.normalizeCertificate('  ')).toBeUndefined();
  });

  it('accepts a real PEM certificate and returns its Base64 DER body', () => {
    expect(successFactorsKeys.normalizeCertificate(testHelpers.TEST_CERTIFICATE_PEM)).toBe(certificateBody);
  });

  it('accepts the bare Base64 body SAP asks for at registration', () => {
    expect(successFactorsKeys.normalizeCertificate(certificateBody)).toBe(certificateBody);
  });

  it.each([
    ['\\n', '\\n'],
    ['\\r\\n', '\\r\\n'],
    ['\\r', '\\r'],
  ])('accepts a PEM certificate with escaped %s line breaks', (_label, escape) => {
    expect(successFactorsKeys.normalizeCertificate(testHelpers.TEST_CERTIFICATE_PEM.replace(/\n/g, escape))).toBe(certificateBody);
  });

  it.each([
    ['a PKCS#8 PEM private key', keys.privateKeyPkcs8Pem],
    ['a PKCS#1 PEM private key', keys.privateKeyPkcs1Pem],
    ['a bare Base64 PKCS#8 private key', keys.privateKeyDerBase64],
    ['the SuccessFactors key###suffix export', Buffer.from(`${keys.privateKeyDerBase64}###ACME`, 'utf8').toString('base64')],
  ])('refuses %s and says it looks like a private key, without echoing it', (_label, value) => {
    try {
      successFactorsKeys.normalizeCertificate(value);
      expect.unreachable();
    } catch (error) {
      expect(String(error)).toContain('looks like a private key');
      expect(String(error)).not.toContain(keys.privateKeyDerBase64.slice(20, 60));
    }
  });

  it('matches the certificate to the private key', () => {
    const privateKey = successFactorsKeys.parsePrivateKey(keys.privateKeyPkcs8Pem);
    const own = testHelpers.createSelfSignedCertificatePem(keys.privateKeyPkcs8Pem);
    const other = testHelpers.createSelfSignedCertificatePem(testHelpers.createRsaKeyPair().privateKeyPkcs8Pem);
    expect(successFactorsKeys.normalizeCertificateForKey({ value: own, privateKey })).toBe(
      own.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, ''),
    );
    expect(successFactorsKeys.normalizeCertificateForKey({ value: undefined, privateKey })).toBeUndefined();
    expect(() => successFactorsKeys.normalizeCertificateForKey({ value: other, privateKey })).toThrow(
      'X.509 Certificate does not belong to the Private Key',
    );
  });

  it('says the decoded "key###suffix" export looks like a private key', () => {
    expect(() => successFactorsKeys.normalizeCertificate(`${keys.privateKeyDerBase64}###ACME`)).toThrow(
      'looks like a private key',
    );
  });

  it('refuses random Base64 that is not a certificate', () => {
    const random = Buffer.from('this is not an X.509 certificate at all').toString('base64');
    expect(() => successFactorsKeys.normalizeCertificate(random)).toThrow('not a valid X.509 certificate');
  });

  it('refuses the old fake MIIB body', () => {
    expect(() => successFactorsKeys.normalizeCertificate('MIIBabc=')).toThrow('not a valid X.509 certificate');
  });

  it('rejects non-Base64 text', () => {
    expect(() => successFactorsKeys.normalizeCertificate('not a cert!')).toThrow('X.509 Certificate');
  });
});
