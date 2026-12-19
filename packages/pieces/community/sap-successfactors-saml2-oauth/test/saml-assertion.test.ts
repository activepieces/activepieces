import { createPrivateKey } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { samlAssertion } from '../src/lib/common/saml-assertion';
import { testHelpers } from './helpers';

const keys = testHelpers.createRsaKeyPair();
const NOW = new Date('2026-12-13T10:00:00.000Z');

function buildXml({ certificate, clientId = 'API-KEY-123', userId = 'sfadmin' }: { certificate?: string; clientId?: string; userId?: string } = {}) {
  return testHelpers.decodeAssertion(
    samlAssertion.createSignedAssertion({
      tokenUrl: 'https://api4.successfactors.com/oauth/token',
      clientId,
      userId,
      privateKey: createPrivateKey(keys.privateKeyPkcs8Pem),
      certificate,
      now: NOW,
    }),
  );
}

describe('samlAssertion.createSignedAssertion', () => {
  it('produces an XML-DSig signature that an independent verifier (xml-crypto) accepts', () => {
    const xml = buildXml();
    expect(testHelpers.verifyAssertionSignature({ xml, publicKeyPem: keys.publicKeyPem })).toBe(true);
  });

  it('accepts the signature when the optional X.509 certificate is embedded', () => {
    const xml = buildXml({ certificate: 'MIIBfakeCertificateBody' });
    expect(xml).toContain('<ds:KeyInfo><ds:X509Data><ds:X509Certificate>MIIBfakeCertificateBody</ds:X509Certificate></ds:X509Data></ds:KeyInfo>');
    expect(testHelpers.verifyAssertionSignature({ xml, publicKeyPem: keys.publicKeyPem })).toBe(true);
  });

  it('keeps the signature valid for values that need XML escaping', () => {
    const xml = buildXml({ userId: 'o\'brien&<co>"', clientId: 'key&<>' });
    expect(testHelpers.verifyAssertionSignature({ xml, publicKeyPem: keys.publicKeyPem })).toBe(true);
    const doc = testHelpers.parseXml(xml);
    expect(doc.getElementsByTagNameNS(testHelpers.SAML_NS, 'NameID')[0].textContent).toBe('o\'brien&<co>"');
  });

  it('fails verification when the signed content is tampered with', () => {
    const xml = buildXml().replace('API-KEY-123', 'API-KEY-999');
    expect(testHelpers.verifyAssertionSignature({ xml, publicKeyPem: keys.publicKeyPem })).toBe(false);
  });

  it('fails verification against a different key pair', () => {
    const other = testHelpers.createRsaKeyPair();
    expect(testHelpers.verifyAssertionSignature({ xml: buildXml(), publicKeyPem: other.publicKeyPem })).toBe(false);
  });

  it('contains every element SAP requires for IdP-based assertions', () => {
    const doc = testHelpers.parseXml(buildXml());
    const one = (name: string) => doc.getElementsByTagNameNS(testHelpers.SAML_NS, name)[0];

    const assertion = one('Assertion');
    expect(assertion.getAttribute('Version')).toBe('2.0');
    expect(assertion.getAttribute('IssueInstant')).toBe('2026-12-13T10:00:00.000Z');
    expect(assertion.getAttribute('ID')).toMatch(/^_[0-9a-f-]{36}$/);

    expect(one('Issuer').textContent).toBe('www.successfactors.com');
    expect(one('NameID').textContent).toBe('sfadmin');
    expect(one('NameID').getAttribute('Format')).toBe('urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified');
    expect(one('SubjectConfirmation').getAttribute('Method')).toBe('urn:oasis:names:tc:SAML:2.0:cm:bearer');
    expect(one('SubjectConfirmationData').getAttribute('Recipient')).toBe('https://api4.successfactors.com/oauth/token');
    expect(one('SubjectConfirmationData').getAttribute('NotOnOrAfter')).toBe('2026-12-13T10:10:00.000Z');
    expect(one('Conditions').getAttribute('NotBefore')).toBe('2026-12-13T09:55:00.000Z');
    expect(one('Conditions').getAttribute('NotOnOrAfter')).toBe('2026-12-13T10:10:00.000Z');
    expect(one('Audience').textContent).toBe('www.successfactors.com');
    expect(one('AuthnStatement').getAttribute('AuthnInstant')).toBe('2026-12-13T10:00:00.000Z');
    expect(one('Attribute').getAttribute('Name')).toBe('api_key');
    expect(one('AttributeValue').textContent).toBe('API-KEY-123');
    expect(one('AttributeValue').getAttribute('xsi:type')).toBe('xs:string');
  });

  it('signs with RSA-SHA256, SHA-256 digest and exclusive canonicalization, placed after the Issuer', () => {
    const xml = buildXml();
    const doc = testHelpers.parseXml(xml);
    const algorithm = (name: string) => doc.getElementsByTagNameNS(testHelpers.DSIG_NS, name)[0].getAttribute('Algorithm');
    expect(algorithm('SignatureMethod')).toBe('http://www.w3.org/2001/04/xmldsig-more#rsa-sha256');
    expect(algorithm('DigestMethod')).toBe('http://www.w3.org/2001/04/xmlenc#sha256');
    expect(algorithm('CanonicalizationMethod')).toBe('http://www.w3.org/2001/10/xml-exc-c14n#');
    const transforms = Array.from(doc.getElementsByTagNameNS(testHelpers.DSIG_NS, 'Transform')).map((node) => node.getAttribute('Algorithm'));
    expect(transforms).toEqual(['http://www.w3.org/2000/09/xmldsig#enveloped-signature', 'http://www.w3.org/2001/10/xml-exc-c14n#']);
    expect(xml.indexOf('</saml2:Issuer><ds:Signature')).toBeGreaterThan(0);
  });

  it('never embeds the private key in the assertion', () => {
    const xml = buildXml();
    const keyBody = keys.privateKeyDerBase64.slice(40, 100);
    expect(xml).not.toContain(keyBody);
    expect(xml).not.toContain('PRIVATE KEY');
  });

  it('creates a unique assertion ID on every call', () => {
    const first = testHelpers.parseXml(buildXml()).getElementsByTagNameNS(testHelpers.SAML_NS, 'Assertion')[0].getAttribute('ID');
    const second = testHelpers.parseXml(buildXml()).getElementsByTagNameNS(testHelpers.SAML_NS, 'Assertion')[0].getAttribute('ID');
    expect(first).not.toBe(second);
  });
});
