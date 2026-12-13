import { generateKeyPairSync } from 'node:crypto';
import { DOMParser } from '@xmldom/xmldom';
import { SignedXml } from 'xml-crypto';

function createRsaKeyPair() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return {
    privateKeyPkcs8Pem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    privateKeyPkcs1Pem: privateKey.export({ format: 'pem', type: 'pkcs1' }).toString(),
    privateKeyDerBase64: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
    publicKeyPem: publicKey.export({ format: 'pem', type: 'spki' }).toString(),
  };
}

function decodeAssertion(assertion: string): string {
  return Buffer.from(assertion, 'base64').toString('utf8');
}

function verifyAssertionSignature({ xml, publicKeyPem }: { xml: string; publicKeyPem: string }): boolean {
  const match = /<ds:Signature[\s\S]*<\/ds:Signature>/.exec(xml);
  if (!match) {
    return false;
  }
  const verifier = new SignedXml({ publicCert: publicKeyPem });
  verifier.loadSignature(match[0]);
  try {
    return verifier.checkSignature(xml);
  } catch {
    return false;
  }
}

function parseXml(xml: string) {
  return new DOMParser().parseFromString(xml, 'text/xml');
}

const TEST_CERTIFICATE_PEM = [
  '-----BEGIN CERTIFICATE-----',
  'MIIBjzCCATWgAwIBAgIUbVY4l8Mf+QVw9hAkIfM7CyG8iF0wCgYIKoZIzj0EAwIw',
  'HDEaMBgGA1UEAwwRYWN0aXZlcGllY2VzLXRlc3QwIBcNMjYxMjEzMTQzOTE3WhgP',
  'MjEyNjExMTkxNDM5MTdaMBwxGjAYBgNVBAMMEWFjdGl2ZXBpZWNlcy10ZXN0MFkw',
  'EwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEN0xOlIl8jy29xEtsOU+PyClntr5YWmeU',
  'W4LGJtaE7LZREn2jrNqzzXW6w5eV7FDgI04mY3xkqIRuBWtIw7or86NTMFEwHQYD',
  'VR0OBBYEFLPHWoa55qDZAZYpfodFXnB9dlv2MB8GA1UdIwQYMBaAFLPHWoa55qDZ',
  'AZYpfodFXnB9dlv2MA8GA1UdEwEB/wQFMAMBAf8wCgYIKoZIzj0EAwIDSAAwRQIh',
  'AL3jgA4Q831PXib8n2Z8YqlT/PK4AdbdX512DUf836t5AiA91ULbhzwxl6ofUURH',
  'OqqLgG50UEBnmsvUvGUJJyPkfQ==',
  '-----END CERTIFICATE-----'
].join('\n');

const SAML_NS = 'urn:oasis:names:tc:SAML:2.0:assertion';
const DSIG_NS = 'http://www.w3.org/2000/09/xmldsig#';

export const testHelpers = {
  createRsaKeyPair,
  decodeAssertion,
  verifyAssertionSignature,
  parseXml,
  TEST_CERTIFICATE_PEM,
  SAML_NS,
  DSIG_NS,
};
