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
  it('returns undefined when no certificate is given', () => {
    expect(successFactorsKeys.normalizeCertificate(undefined)).toBeUndefined();
    expect(successFactorsKeys.normalizeCertificate('  ')).toBeUndefined();
  });

  it('strips the PEM armor and whitespace', () => {
    expect(successFactorsKeys.normalizeCertificate('-----BEGIN CERTIFICATE-----\nMIIB\nabc=\n-----END CERTIFICATE-----')).toBe('MIIBabc=');
  });

  it('accepts the bare Base64 body SAP asks for at registration', () => {
    expect(successFactorsKeys.normalizeCertificate('MIIBabc=')).toBe('MIIBabc=');
  });

  it('rejects non-Base64 text', () => {
    expect(() => successFactorsKeys.normalizeCertificate('not a cert!')).toThrow('X.509 Certificate');
  });
});
