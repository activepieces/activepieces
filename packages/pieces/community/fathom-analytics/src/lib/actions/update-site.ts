import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput, FathomSite } from '../common/client';
import { SHARING_OPTIONS } from '../common/constants';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const updateSite = createAction({
  name: 'update_site',
  displayName: 'Update Site',
  description: 'Change a site\'s name, sharing, share password or timezone. Only the fields you fill in are changed.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Update a Fathom Analytics site by site ID: rename it, change its sharing (none, private with a password, public) or its timezone. Only the fields given are sent; the rest stay as they are. Repeating the call with the same values leaves the site unchanged.',
    idempotent: true,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.site,
  props: {
    site_id: fathomProps.site(),
    name: Property.ShortText({
      displayName: 'Name',
      description: 'New name (up to 255 characters). Leave empty to keep it.',
      required: false,
    }),
    sharing: Property.StaticDropdown({
      displayName: 'Sharing',
      description: 'New sharing setting. Leave empty to keep it.',
      required: false,
      options: { options: SHARING_OPTIONS },
    }),
    share_password: Property.ShortText({
      displayName: 'Share Password',
      description: 'New password for a private site. Note: step inputs are stored in the run log.',
      required: false,
    }),
    timezone: Property.ShortText({
      displayName: 'Timezone',
      description: 'New timezone, e.g. "Europe/London". Leave empty to keep it.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const siteId = fathomInput.requireText({ value: propsValue.site_id, label: 'Site ID' });
    fathomInput.validateSharing({ sharing: propsValue.sharing, sharePassword: propsValue.share_password });
    if (propsValue.share_password && propsValue.share_password.trim() === '') {
      throw new Error('Share Password cannot be only spaces.');
    }
    if (propsValue.share_password && !propsValue.sharing) {
      const current = await fathomClient.request<FathomSite>({
        token: auth.secret_text,
        method: HttpMethod.GET,
        path: ['sites', siteId],
        operation: 'read the site sharing',
      });
      if (current.sharing !== 'private') {
        throw new Error('Share Password only applies to a private site. Set Sharing to "Private" in the same step.');
      }
    }
    const body: Record<string, unknown> = {};
    const name = propsValue.name?.trim();
    if (name) {
      if (name.length > 255) {
        throw new Error('Name must be 255 characters or fewer.');
      }
      body['name'] = name;
    }
    if (propsValue.sharing) body['sharing'] = propsValue.sharing;
    if (propsValue.share_password) body['share_password'] = propsValue.share_password;
    const timezone = fathomInput.parseTimezone(propsValue.timezone);
    if (timezone) body['timezone'] = timezone;
    if (Object.keys(body).length === 0) {
      throw new Error('Fill in at least one field to change: Name, Sharing, Share Password or Timezone.');
    }
    const site = await fathomClient.request<FathomSite>({
      token: auth.secret_text,
      method: HttpMethod.POST,
      path: ['sites', siteId],
      body,
      operation: 'update the site',
    });
    return fathomInput.siteOutput(site);
  },
});
