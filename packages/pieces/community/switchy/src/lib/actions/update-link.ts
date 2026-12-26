import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { switchyAuth } from '../auth';
import { switchyApi } from '../common/client';
import { switchyProps } from '../common/props';

const ON_OFF = {
  options: [
    { label: 'Turn on', value: 'on' },
    { label: 'Turn off', value: 'off' },
  ],
};

export const updateLinkAction = createAction({
  auth: switchyAuth,
  name: 'update_link',
  displayName: 'Update Link',
  description: 'Change the destination, sharing preview, tags or settings of a short link',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Changes a short link found by its domain and slug, sending only the fields given; the domain and slug themselves cannot be changed. Running it again with the same values leaves the link the same.',
    idempotent: true,
  },
  props: {
    domain: switchyProps.domain({ description: 'The domain of the short link to change.', required: true }),
    slug: Property.ShortText({
      displayName: 'Slug',
      description:
        'The part after the slash of the short link to change, for example spring-sale in go.example.com/spring-sale. Map the Slug of a Create Link or Find Links step, or copy it from the Switchy dashboard.',
      required: true,
    }),
    url: Property.ShortText({
      displayName: 'Destination URL',
      description: 'The new page the short link sends people to. Leave empty to keep the current one.',
      required: false,
    }),
    ...switchyProps.linkFields({ updating: true }),
    masking: Property.StaticDropdown({
      displayName: 'Mask The Destination',
      description: 'Keep the short link in the address bar of the browser instead of showing the destination URL. Leave empty for no change.',
      advanced: true,
      required: false,
      options: ON_OFF,
    }),
    showGdpr: Property.StaticDropdown({
      displayName: 'Show GDPR Popup',
      description: 'Show the Switchy GDPR consent popup to visitors when the link carries retargeting pixels. Leave empty for no change.',
      advanced: true,
      required: false,
      options: ON_OFF,
    }),
  },
  async run({ auth, propsValue }) {
    const domain = switchyApi.text(propsValue.domain);
    const slug = switchyApi.text(propsValue.slug);
    if (domain === undefined || slug === undefined) {
      throw new Error('Domain and Slug are required to find the link.');
    }
    const url = switchyApi.text(propsValue.url);
    const link = {
      ...(url === undefined ? {} : { url }),
      ...switchyApi.linkChanges({ fields: propsValue }),
      ...(propsValue.masking ? { masking: propsValue.masking === 'on' } : {}),
      ...(propsValue.showGdpr ? { showGDPR: propsValue.showGdpr === 'on' } : {}),
    };
    if (Object.keys(link).length === 0) {
      throw new Error('Nothing to change. Fill in at least one field.');
    }
    const body = await switchyApi.call({
      token: auth.secret_text,
      method: HttpMethod.PUT,
      path: `/links/by-domain/${encodeURIComponent(domain)}/${encodeURIComponent(slug)}`,
      body: { link },
    });
    return switchyApi.linkOutput({ body, domain, slug });
  },
});
