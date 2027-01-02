import { createHash, createSign, KeyObject, randomUUID } from 'node:crypto';

function createSignedAssertion({
  tokenUrl,
  clientId,
  userId,
  privateKey,
  certificate,
  now,
}: CreateAssertionParams): string {
  const issuedAt = now ?? new Date();
  const assertionId = `_${randomUUID()}`;
  const notBefore = new Date(issuedAt.getTime() - CLOCK_SKEW_MS);
  const notOnOrAfter = new Date(issuedAt.getTime() + ASSERTION_LIFETIME_MS);

  const issuer = element({
    name: 'saml2:Issuer',
    children: [SAML_ISSUER],
  });

  const unsignedAssertion = element({
    name: 'saml2:Assertion',
    namespaces: { saml2: SAML_ASSERTION_NS },
    attributes: [
      { name: 'ID', value: assertionId },
      { name: 'IssueInstant', value: issuedAt.toISOString() },
      { name: 'Version', value: '2.0' },
    ],
    children: [
      issuer,
      buildSubject({ userId, tokenUrl, notOnOrAfter }),
      buildConditions({ notBefore, notOnOrAfter }),
      buildAuthnStatement({ issuedAt, sessionIndex: assertionId }),
      buildAttributeStatement({ clientId }),
    ],
  });

  const digest = createHash('sha256')
    .update(canonicalize({ node: unsignedAssertion, inScope: {} }))
    .digest('base64');

  const signedInfo = buildSignedInfo({ assertionId, digest });
  const signatureNamespaces = {
    saml2: SAML_ASSERTION_NS,
    ds: XML_DSIG_NS,
  };
  const signatureValue = createSign('RSA-SHA256')
    .update(canonicalize({ node: signedInfo, inScope: signatureNamespaces }))
    .sign(privateKey, 'base64');

  const signature = element({
    name: 'ds:Signature',
    namespaces: { ds: XML_DSIG_NS },
    children: [
      signedInfo,
      element({ name: 'ds:SignatureValue', children: [signatureValue] }),
      ...(certificate ? [buildKeyInfo({ certificate })] : []),
    ],
  });

  const [, ...restOfAssertion] = unsignedAssertion.children;
  const signedAssertion: XmlElement = {
    ...unsignedAssertion,
    children: [issuer, signature, ...restOfAssertion],
  };

  return Buffer.from(serialize({ node: signedAssertion }), 'utf8').toString(
    'base64',
  );
}

function canonicalize({
  node,
  inScope,
}: {
  node: XmlElement;
  inScope: Record<string, string>;
}): string {
  return renderCanonical({ node, inScope, rendered: {} });
}

function renderCanonical({
  node,
  inScope,
  rendered,
}: {
  node: XmlElement;
  inScope: Record<string, string>;
  rendered: Record<string, string>;
}): string {
  const scope = { ...inScope, ...node.namespaces };
  const usedPrefixes = [
    prefixOf(node.name),
    ...node.attributes.map((attribute) => prefixOf(attribute.name)),
  ].filter((prefix): prefix is string => prefix !== undefined);

  const declarations = [...new Set(usedPrefixes)]
    .filter((prefix) => rendered[prefix] !== scope[prefix])
    .sort()
    .map((prefix) => {
      const uri = scope[prefix];
      if (uri === undefined) {
        throw new Error(`Undeclared XML namespace prefix ${prefix}.`);
      }
      return { prefix, uri };
    });

  const nextRendered = declarations.reduce<Record<string, string>>(
    (acc, { prefix, uri }) => ({ ...acc, [prefix]: uri }),
    rendered,
  );

  const sortedAttributes = [...node.attributes].sort((left, right) =>
    compareAttributes({ left, right, scope }),
  );

  const openTag = [
    `<${node.name}`,
    ...declarations.map(
      ({ prefix, uri }) => ` xmlns:${prefix}="${escapeAttribute(uri)}"`,
    ),
    ...sortedAttributes.map(
      (attribute) => ` ${attribute.name}="${escapeAttribute(attribute.value)}"`,
    ),
    '>',
  ].join('');

  const content = node.children
    .map((child) =>
      typeof child === 'string'
        ? escapeText(child)
        : renderCanonical({ node: child, inScope: scope, rendered: nextRendered }),
    )
    .join('');

  return `${openTag}${content}</${node.name}>`;
}

function serialize({ node }: { node: XmlElement }): string {
  const declarations = Object.keys(node.namespaces)
    .sort()
    .map((prefix) => ` xmlns:${prefix}="${escapeAttribute(node.namespaces[prefix])}"`);
  const attributes = node.attributes.map(
    (attribute) => ` ${attribute.name}="${escapeAttribute(attribute.value)}"`,
  );
  const content = node.children
    .map((child) =>
      typeof child === 'string' ? escapeText(child) : serialize({ node: child }),
    )
    .join('');

  return `<${node.name}${declarations.join('')}${attributes.join('')}>${content}</${node.name}>`;
}

function compareAttributes({
  left,
  right,
  scope,
}: {
  left: XmlAttribute;
  right: XmlAttribute;
  scope: Record<string, string>;
}): number {
  const leftKey = attributeSortKey({ attribute: left, scope });
  const rightKey = attributeSortKey({ attribute: right, scope });

  if (leftKey.namespace !== rightKey.namespace) {
    return leftKey.namespace < rightKey.namespace ? -1 : 1;
  }

  if (leftKey.localName === rightKey.localName) {
    return 0;
  }

  return leftKey.localName < rightKey.localName ? -1 : 1;
}

function attributeSortKey({
  attribute,
  scope,
}: {
  attribute: XmlAttribute;
  scope: Record<string, string>;
}): { namespace: string; localName: string } {
  const prefix = prefixOf(attribute.name);

  if (prefix === undefined) {
    return { namespace: '', localName: attribute.name };
  }

  return {
    namespace: scope[prefix] ?? '',
    localName: attribute.name.slice(prefix.length + 1),
  };
}

function prefixOf(name: string): string | undefined {
  const separator = name.indexOf(':');
  return separator > 0 ? name.slice(0, separator) : undefined;
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;')
    .replace(/\t/g, '&#x9;')
    .replace(/\n/g, '&#xA;')
    .replace(/\r/g, '&#xD;');
}

function escapeText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r/g, '&#xD;');
}

function element({
  name,
  namespaces = {},
  attributes = [],
  children = [],
}: {
  name: string;
  namespaces?: Record<string, string>;
  attributes?: XmlAttribute[];
  children?: XmlNode[];
}): XmlElement {
  return { name, namespaces, attributes, children };
}

function buildSubject({
  userId,
  tokenUrl,
  notOnOrAfter,
}: {
  userId: string;
  tokenUrl: string;
  notOnOrAfter: Date;
}): XmlElement {
  return element({
    name: 'saml2:Subject',
    children: [
      element({
        name: 'saml2:NameID',
        attributes: [{ name: 'Format', value: NAME_ID_FORMAT_UNSPECIFIED }],
        children: [userId],
      }),
      element({
        name: 'saml2:SubjectConfirmation',
        attributes: [{ name: 'Method', value: SUBJECT_CONFIRMATION_BEARER }],
        children: [
          element({
            name: 'saml2:SubjectConfirmationData',
            attributes: [
              { name: 'NotOnOrAfter', value: notOnOrAfter.toISOString() },
              { name: 'Recipient', value: tokenUrl },
            ],
          }),
        ],
      }),
    ],
  });
}

function buildConditions({
  notBefore,
  notOnOrAfter,
}: {
  notBefore: Date;
  notOnOrAfter: Date;
}): XmlElement {
  return element({
    name: 'saml2:Conditions',
    attributes: [
      { name: 'NotBefore', value: notBefore.toISOString() },
      { name: 'NotOnOrAfter', value: notOnOrAfter.toISOString() },
    ],
    children: [
      element({
        name: 'saml2:AudienceRestriction',
        children: [
          element({ name: 'saml2:Audience', children: [SAML_AUDIENCE] }),
        ],
      }),
    ],
  });
}

function buildAuthnStatement({
  issuedAt,
  sessionIndex,
}: {
  issuedAt: Date;
  sessionIndex: string;
}): XmlElement {
  return element({
    name: 'saml2:AuthnStatement',
    attributes: [
      { name: 'AuthnInstant', value: issuedAt.toISOString() },
      { name: 'SessionIndex', value: sessionIndex },
    ],
    children: [
      element({
        name: 'saml2:AuthnContext',
        children: [
          element({
            name: 'saml2:AuthnContextClassRef',
            children: [AUTHN_CONTEXT_UNSPECIFIED],
          }),
        ],
      }),
    ],
  });
}

function buildAttributeStatement({ clientId }: { clientId: string }): XmlElement {
  return element({
    name: 'saml2:AttributeStatement',
    namespaces: { xs: XML_SCHEMA_NS, xsi: XML_SCHEMA_INSTANCE_NS },
    children: [
      element({
        name: 'saml2:Attribute',
        attributes: [{ name: 'Name', value: 'api_key' }],
        children: [
          element({
            name: 'saml2:AttributeValue',
            attributes: [{ name: 'xsi:type', value: 'xs:string' }],
            children: [clientId],
          }),
        ],
      }),
    ],
  });
}

function buildSignedInfo({
  assertionId,
  digest,
}: {
  assertionId: string;
  digest: string;
}): XmlElement {
  return element({
    name: 'ds:SignedInfo',
    children: [
      element({
        name: 'ds:CanonicalizationMethod',
        attributes: [{ name: 'Algorithm', value: EXC_C14N_ALGORITHM }],
      }),
      element({
        name: 'ds:SignatureMethod',
        attributes: [{ name: 'Algorithm', value: RSA_SHA256_ALGORITHM }],
      }),
      element({
        name: 'ds:Reference',
        attributes: [{ name: 'URI', value: `#${assertionId}` }],
        children: [
          element({
            name: 'ds:Transforms',
            children: [
              element({
                name: 'ds:Transform',
                attributes: [{ name: 'Algorithm', value: ENVELOPED_SIGNATURE_TRANSFORM }],
              }),
              element({
                name: 'ds:Transform',
                attributes: [{ name: 'Algorithm', value: EXC_C14N_ALGORITHM }],
              }),
            ],
          }),
          element({
            name: 'ds:DigestMethod',
            attributes: [{ name: 'Algorithm', value: SHA256_DIGEST_ALGORITHM }],
          }),
          element({ name: 'ds:DigestValue', children: [digest] }),
        ],
      }),
    ],
  });
}

function buildKeyInfo({ certificate }: { certificate: string }): XmlElement {
  return element({
    name: 'ds:KeyInfo',
    children: [
      element({
        name: 'ds:X509Data',
        children: [
          element({ name: 'ds:X509Certificate', children: [certificate] }),
        ],
      }),
    ],
  });
}

const SAML_ASSERTION_NS = 'urn:oasis:names:tc:SAML:2.0:assertion';
const XML_DSIG_NS = 'http://www.w3.org/2000/09/xmldsig#';
const XML_SCHEMA_NS = 'http://www.w3.org/2001/XMLSchema';
const XML_SCHEMA_INSTANCE_NS = 'http://www.w3.org/2001/XMLSchema-instance';
const EXC_C14N_ALGORITHM = 'http://www.w3.org/2001/10/xml-exc-c14n#';
const ENVELOPED_SIGNATURE_TRANSFORM =
  'http://www.w3.org/2000/09/xmldsig#enveloped-signature';
const RSA_SHA256_ALGORITHM = 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256';
const SHA256_DIGEST_ALGORITHM = 'http://www.w3.org/2001/04/xmlenc#sha256';
const NAME_ID_FORMAT_UNSPECIFIED =
  'urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified';
const SUBJECT_CONFIRMATION_BEARER = 'urn:oasis:names:tc:SAML:2.0:cm:bearer';
const AUTHN_CONTEXT_UNSPECIFIED =
  'urn:oasis:names:tc:SAML:2.0:ac:classes:unspecified';
const SAML_ISSUER = 'www.successfactors.com';
const SAML_AUDIENCE = 'www.successfactors.com';
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const ASSERTION_LIFETIME_MS = 10 * 60 * 1000;

export const samlAssertion = {
  createSignedAssertion,
};

type XmlAttribute = {
  name: string;
  value: string;
};

type XmlNode = XmlElement | string;

type XmlElement = {
  name: string;
  namespaces: Record<string, string>;
  attributes: XmlAttribute[];
  children: XmlNode[];
};

type CreateAssertionParams = {
  tokenUrl: string;
  clientId: string;
  userId: string;
  privateKey: KeyObject;
  certificate?: string;
  now?: Date;
};
