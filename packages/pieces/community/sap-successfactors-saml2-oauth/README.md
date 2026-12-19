# SAP SuccessFactors SAML2 OAuth

SAP SuccessFactors OData V2 piece that connects with the OAuth 2.0 SAML 2.0 Bearer Assertion grant (`urn:ietf:params:oauth:grant-type:saml2-bearer`). Basic Auth, OIDC and other SuccessFactors authentication methods are not supported.

## How the connection works

1. The piece builds a SAML 2.0 assertion (Issuer, Subject/NameID = user ID, Recipient = `<API server>/oauth/token`, Audience `www.successfactors.com`, a 10-minute validity window, and the `api_key` attribute) and signs it locally with the connection's private key (RSA-SHA256, exclusive canonicalization, enveloped signature).
2. It posts the assertion to `<API server>/oauth/token` with `company_id`, `client_id` and `grant_type`.
3. The returned access token (valid for about 24 hours) is cached and refreshed by the platform.

The private key never leaves the Activepieces engine. The deprecated `/oauth/idp` endpoint, which needs the private key in the request and which SAP deletes on May 14, 2027, is not used.

## Connection fields

- **API Server URL**: the API server of your data center, for example `https://api4.successfactors.com`. Only SAP SuccessFactors API hosts are accepted.
- **Company ID**
- **API Key (Client ID)**: from Admin Center → API Center → OAuth Configuration for OData.
- **User ID**: the API user the assertion represents.
- **Private Key**: the RSA private key of the X.509 certificate registered for the OAuth client, as PEM or Base64.
- **X.509 Certificate** (optional): added to the assertion's KeyInfo when set.

## Actions

- **Get User**: reads one `User` entity by `userId` (`$select` of userId, username, firstName, lastName, defaultFullName, email, status, empId, department, division, title).
- **Custom API Call**: any OData V2 request under `<API server>/odata/v2`. URLs outside that base are rejected before the token is attached.
