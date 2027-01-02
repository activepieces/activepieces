import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { successFactorsHttp } from './common/http';
import { successFactorsKeys } from './common/private-key';
import { samlAssertion } from './common/saml-assertion';
import { SuccessFactorsAuthProps } from './common/types';

async function generateSuccessFactorsToken(
  auth: SuccessFactorsAuthProps,
): Promise<{ access_token: string; expires_in: number }> {
  return requestToken({ auth, timeoutMs: AUTH_REQUEST_TIMEOUT_MS });
}

async function requestToken({
  auth,
  timeoutMs,
}: {
  auth: SuccessFactorsAuthProps;
  timeoutMs: number;
}): Promise<{ access_token: string; expires_in: number }> {
  const apiServerUrl = successFactorsHttp.normalizeApiServerUrl(auth.api_server_url);
  const tokenUrl = `${apiServerUrl}/oauth/token`;
  const clientId = successFactorsHttp.requireNonEmpty({
    value: auth.client_id,
    fieldName: 'API Key (Client ID)',
  });
  const userId = successFactorsHttp.requireNonEmpty({
    value: auth.user_id,
    fieldName: 'User ID',
  });
  const companyId = successFactorsHttp.requireNonEmpty({
    value: auth.company_id,
    fieldName: 'Company ID',
  });
  const privateKey = successFactorsKeys.parsePrivateKey(auth.private_key ?? '');
  const certificate = successFactorsKeys.normalizeCertificateForKey({
    value: auth.certificate,
    privateKey,
  });

  const assertion = samlAssertion.createSignedAssertion({
    tokenUrl,
    clientId,
    userId,
    privateKey,
    certificate,
  });

  try {
    const response = await httpClient.sendRequest(
      {
        method: HttpMethod.POST,
        url: tokenUrl,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({
          company_id: companyId,
          client_id: clientId,
          grant_type: SAML_BEARER_GRANT,
          assertion,
        }).toString(),
        followRedirects: false,
        redactBodyInErrors: true,
        timeout: timeoutMs,
      },
      { dispatcher: await successFactorsHttp.verifiedTlsDispatcher() },
    );
    return parseTokenResponse(response.body);
  } catch (error) {
    throw successFactorsHttp.toSuccessFactorsError({ error, timeoutMs });
  }
}

function parseTokenResponse(body: unknown): { access_token: string; expires_in: number } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new Error('SAP SuccessFactors returned an invalid token response.');
  }

  const accessToken: unknown = Reflect.get(body, 'access_token');
  const expiresIn = Number(Reflect.get(body, 'expires_in'));

  if (typeof accessToken !== 'string' || accessToken.trim() === '') {
    throw new Error('SAP SuccessFactors token response did not contain an access_token.');
  }

  if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new Error('SAP SuccessFactors token response contained an invalid expires_in.');
  }

  return { access_token: accessToken.trim(), expires_in: Math.floor(expiresIn) };
}

async function validateConnection(
  auth: SuccessFactorsAuthProps,
): Promise<{ valid: true } | { valid: false; error: string }> {
  try {
    const token = await requestToken({ auth, timeoutMs: AUTH_REQUEST_TIMEOUT_MS });
    await successFactorsHttp.apiCall({
      apiServerUrl: auth.api_server_url,
      accessToken: token.access_token,
      method: HttpMethod.GET,
      path: '/oauth/validate',
      timeoutMs: AUTH_REQUEST_TIMEOUT_MS,
    });
    return { valid: true };
  } catch (error) {
    if (
      error instanceof successFactorsHttp.SuccessFactorsApiError &&
      REJECTED_CONNECTION_STATUSES.has(error.status)
    ) {
      return {
        valid: false,
        error: successFactorsHttp.formatHttpFailure({
          hint: error.status === 403 ? FORBIDDEN_CONNECTION_HINT : REJECTED_CONNECTION_HINT,
          status: error.status,
          vendorMessage: error.vendorMessage,
        }),
      };
    }
    return { valid: false, error: error instanceof Error ? error.message : String(error) };
  }
}

const SAML_BEARER_GRANT = 'urn:ietf:params:oauth:grant-type:saml2-bearer';
const AUTH_REQUEST_TIMEOUT_MS = 25_000;
const REJECTED_CONNECTION_STATUSES = new Set([400, 401, 403]);
const REJECTED_CONNECTION_HINT =
  'SAP SuccessFactors rejected the connection. Check the company ID, API key, user ID, and that the private key matches the X.509 certificate registered for the OAuth client.';
const FORBIDDEN_CONNECTION_HINT =
  'SAP SuccessFactors refused access. Check that the API user has the OData API and user read permissions.';

export const successFactorsAuth = PieceAuth.CustomAuth({
  displayName: 'SAP SuccessFactors (OAuth 2.0 SAML Bearer)',
  description: `Connect with the OAuth 2.0 SAML 2.0 Bearer Assertion grant. The SAML assertion is signed locally with your private key; the key itself is never sent to SAP.

**Setup:**
1. In SuccessFactors, go to **Admin Center → API Center → OAuth Configuration for OData** and register a client application with an X.509 certificate. Copy its **API Key**.
2. Paste the private key that belongs to that certificate.
3. Enter the API server of your data center (see SAP's *List of SAP SuccessFactors API Servers*), your company ID and the user ID of the API user.`,
  props: {
    api_server_url: Property.ShortText({
      displayName: 'API Server URL',
      description:
        'Your data center API server, e.g. https://api4.successfactors.com.',
      required: true,
    }),
    company_id: Property.ShortText({
      displayName: 'Company ID',
      description: 'The company ID of your SuccessFactors instance.',
      required: true,
    }),
    client_id: Property.ShortText({
      displayName: 'API Key (Client ID)',
      description: 'The API key of the registered OAuth2 client application.',
      required: true,
    }),
    user_id: Property.ShortText({
      displayName: 'User ID',
      description: 'User ID of the SuccessFactors API user to act as.',
      required: true,
    }),
    private_key: PieceAuth.SecretText({
      displayName: 'Private Key',
      description:
        'RSA private key of the certificate registered for the OAuth client (PEM or Base64).',
      required: true,
    }),
    certificate: Property.LongText({
      displayName: 'X.509 Certificate',
      description:
        'Optional. The registered certificate; when set it is added to the signed assertion.',
      required: false,
    }),
  },
  validate: async ({ auth }) => validateConnection(auth),
  refresh: {
    generate: async ({ auth }) => generateSuccessFactorsToken(auth),
  },
  getConnectionIdentifier: async ({ auth }) => {
    try {
      const companyId = auth.company_id?.trim();
      const userId = auth.user_id?.trim();
      if (!companyId || !userId) {
        return undefined;
      }
      return `${companyId} / ${userId}`;
    } catch {
      return undefined;
    }
  },
  required: true,
});

export const successFactorsAuthHelpers = {
  generateSuccessFactorsToken,
  validateConnection,
  AUTH_REQUEST_TIMEOUT_MS,
};
