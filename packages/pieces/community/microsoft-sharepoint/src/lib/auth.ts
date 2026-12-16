import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { microsoftCloudProperty } from './common/microsoft-cloud';

const authDesc = `
If you'd like to use your own custom Azure app instead of the default app, follow the [Azure app creation guide](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app#register-an-application),
 set the **Redirect URI** to {{redirectUrl}} and add the following **Microsoft Graph (Delegated) permissions** under **API permissions**:
 - Sites.Read.All
 - Sites.ReadWrite.All
 - Sites.Manage.All
 - Files.ReadWrite.All
 - openid
 - email
 - profile
 - offline_access

Leave **Tenant ID** as \`common\` for the default multi-tenant flow, or set it to your Directory (tenant) ID (a GUID) / \`<n>.onmicrosoft.com\` domain if your app registration is single-tenant.`;

export const microsoftSharePointAuth = PieceAuth.OAuth2({
  description: authDesc,
  props: {
    cloud: microsoftCloudProperty,
    tenantId: Property.ShortText({
      displayName: 'Tenant ID',
      description:
        'Use "common" for the default multi-tenant flow, or your Directory ' +
        '(tenant) ID (a GUID) / "<n>.onmicrosoft.com" domain for a ' +
        'single-tenant app registration.',
      required: true,
      defaultValue: 'common',
    }),
  },
  authUrl: 'https://{cloud}/{tenantId}/oauth2/v2.0/authorize',
  tokenUrl: 'https://{cloud}/{tenantId}/oauth2/v2.0/token',
  required: true,
  scope: [
    'openid',
    'email',
    'profile',
    'offline_access',
    'Sites.Read.All',
    'Sites.ReadWrite.All',
    'Sites.Manage.All',
    'Files.ReadWrite.All',
  ],
  prompt: 'omit',
});
