import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput, FathomSite } from '../common/client';
import { MULTI_DOMAIN_OPTIONS, SHARING_OPTIONS } from '../common/constants';
import { fathomSchemas } from '../common/schemas';

export const createSite = createAction({
  name: 'create_site',
  displayName: 'Create Site',
  description: 'Create a new site in Fathom. Needs an API token with full (Admin) access.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Create a new Fathom Analytics site with a name and optional sharing setting (none, private with a password, or public), timezone and multi-domain mode. Returns the new site with its site ID, which the tracking script and other actions use. Needs a full-access token; fails at the account\'s site limit. Not idempotent: every call creates another site, even with the same name.',
    idempotent: false,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.site,
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      description: 'The name of the site (up to 255 characters).',
      required: true,
    }),
    sharing: Property.StaticDropdown({
      displayName: 'Sharing',
      description: 'Who can see the dashboard. Default: none.',
      required: false,
      options: { options: SHARING_OPTIONS },
    }),
    share_password: Property.ShortText({
      displayName: 'Share Password',
      description: 'Required when Sharing is "Private". Note: step inputs are stored in the run log.',
      required: false,
    }),
    timezone: Property.ShortText({
      displayName: 'Timezone',
      description: 'Site timezone, e.g. "Europe/London". Empty: your account\'s default timezone.',
      required: false,
    }),
    multi_domain: Property.Checkbox({
      displayName: 'Multi-Domain',
      description: 'Track several domains in this site.',
      required: false,
    }),
    multi_domain_option: Property.StaticDropdown({
      displayName: 'Multi-Domain Mode',
      description: 'With multi-domain on: combine all domains in one report, or keep them separate.',
      required: false,
      options: { options: MULTI_DOMAIN_OPTIONS },
    }),
  },
  async run({ auth, propsValue }) {
    const name = fathomInput.requireText({ value: propsValue.name, label: 'Name' });
    if (name.length > 255) {
      throw new Error('Name must be 255 characters or fewer.');
    }
    fathomInput.validateSharing({ sharing: propsValue.sharing, sharePassword: propsValue.share_password });
    if (propsValue.share_password && propsValue.share_password.trim() === '') {
      throw new Error('Share Password cannot be only spaces.');
    }
    if (propsValue.share_password && propsValue.sharing !== 'private') {
      throw new Error('Share Password only applies when Sharing is "Private".');
    }
    if (propsValue.multi_domain_option && !propsValue.multi_domain) {
      throw new Error('Multi-Domain Mode needs Multi-Domain to be turned on.');
    }
    const body: Record<string, unknown> = { name };
    if (propsValue.sharing) body['sharing'] = propsValue.sharing;
    if (propsValue.share_password) body['share_password'] = propsValue.share_password;
    const timezone = fathomInput.parseTimezone(propsValue.timezone);
    if (timezone) body['timezone'] = timezone;
    if (propsValue.multi_domain) body['multi_domain'] = true;
    if (propsValue.multi_domain_option) body['multi_domain_option'] = propsValue.multi_domain_option;
    const site = await fathomClient.request<FathomSite>({
      token: auth.secret_text,
      method: HttpMethod.POST,
      path: ['sites'],
      body,
      operation: 'create the site',
    });
    return fathomInput.siteOutput(site);
  },
});
