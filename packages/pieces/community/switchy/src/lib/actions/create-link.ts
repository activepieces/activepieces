import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { switchyAuth } from '../auth';
import { switchyApi } from '../common/client';
import { switchyProps } from '../common/props';

export const createLinkAction = createAction({
  auth: switchyAuth,
  name: 'create_link',
  displayName: 'Create Link',
  description: 'Create a branded short link on one of your Switchy domains',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates one short link on a domain of the Switchy workspace and returns its short URL. Leave the slug empty for a random one; a slug that is already taken on the domain is refused. Each call creates a new link, so a retry without a slug duplicates it.',
    idempotent: false,
  },
  props: {
    url: Property.ShortText({
      displayName: 'Destination URL',
      description: 'The page the short link sends people to, for example https://example.com/spring-sale.',
      required: true,
    }),
    domain: switchyProps.domain({
      description:
        'The domain the short link lives on. Choose one of your own domains: Switchy only lets official partner integrations create links on hi.switchy.io and swiy.io.',
      required: true,
    }),
    slug: Property.ShortText({
      displayName: 'Slug',
      description: 'The part after the slash, for example spring-sale in go.example.com/spring-sale. Leave empty for a random one.',
      required: false,
    }),
    ...switchyProps.linkFields({ updating: false }),
    autofill: Property.Checkbox({
      displayName: 'Fill In Title, Description And Image From The Page',
      description: 'Switchy reads the destination page and fills in the title, description and image you left empty.',
      required: false,
      defaultValue: true,
    }),
    pixels: switchyProps.pixels(),
    masking: Property.Checkbox({
      displayName: 'Mask The Destination',
      description: 'Keep the short link in the address bar of the browser instead of showing the destination URL.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
    showGdpr: Property.Checkbox({
      displayName: 'Show GDPR Popup',
      description: 'Show the Switchy GDPR consent popup to visitors when the link carries retargeting pixels.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
  },
  async run({ auth, propsValue }) {
    const url = switchyApi.text(propsValue.url);
    const domain = switchyApi.text(propsValue.domain);
    const slug = switchyApi.text(propsValue.slug);
    if (url === undefined || domain === undefined) {
      throw new Error('Destination URL and Domain are required.');
    }
    const token = auth.secret_text;
    const pixels = await switchyApi.pixelEntries({ token, ids: switchyApi.strings(propsValue.pixels) });
    const body = await switchyApi.call({
      token,
      method: HttpMethod.POST,
      path: '/links/create',
      body: {
        link: {
          url,
          domain,
          ...(slug === undefined ? {} : { id: slug }),
          ...switchyApi.linkChanges({ fields: propsValue }),
          ...(pixels.length > 0 ? { pixels } : {}),
          ...(propsValue.masking === true ? { masking: true } : {}),
          ...(propsValue.showGdpr === true ? { showGDPR: true } : {}),
        },
        autofill: propsValue.autofill !== false,
      },
    });
    return switchyApi.linkOutput({ body, domain, slug });
  },
});
