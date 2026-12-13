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

const SAML_NS = 'urn:oasis:names:tc:SAML:2.0:assertion';
const DSIG_NS = 'http://www.w3.org/2000/09/xmldsig#';

export const testHelpers = {
  createRsaKeyPair,
  decodeAssertion,
  verifyAssertionSignature,
  parseXml,
  SAML_NS,
  DSIG_NS,
};
