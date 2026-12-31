import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi, VILLAGE_ENRICH_MODE_OPTIONS } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const enrichPerson = createAction({
  auth: villageAuth,
  name: 'enrich_person',
  classification: 'READ',
  displayName: 'Enrich Person',
  description:
    "Get a person's profile from their LinkedIn URL or any link to them.",
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only profile lookup for one person you can already identify by their LinkedIn URL (or a generic url to auto-detect; supply exactly one). Use when you have the URL and want their profile attributes; to find candidates by criteria use Find People, and to get someone\'s email use Enrich Person Email. Cost: free when Village has the profile cached; a live fetch costs credits. Set mode to "cached_only" to never spend credits (a cache miss then returns not found). Read-only.',
    idempotent: true,
  },
  outputSchema: villageSchemas.enrichPerson,
  propertyGroups: [
    {
      key: 'person',
      display: 'section',
      label: 'Person',
      icon: 'user',
      props: ['info', 'linkedin_url', 'url'],
    },
    {
      key: 'options',
      display: 'section',
      label: 'Options',
      icon: 'sliders',
      props: ['mode'],
    },
  ],
  props: {
    info: Property.MarkDown({
      value: 'Fill in exactly one of LinkedIn URL or URL.',
      variant: MarkdownVariant.INFO,
    }),
    linkedin_url: Property.ShortText({
      displayName: 'LinkedIn URL',
      description: "The person's LinkedIn profile.",
      placeholder: 'https://www.linkedin.com/in/janedoe',
      required: false,
    }),
    url: Property.ShortText({
      displayName: 'URL',
      description: 'Any link to the person; Village works out the type.',
      placeholder: 'https://janedoe.com',
      required: false,
    }),
    mode: Property.StaticDropdown({
      displayName: 'Cache Mode',
      description:
        'cached_first (default) charges credits only when Village has to fetch live data; cached_only never charges and returns not found on a cache miss; realtime_only always fetches live and charges when found.',
      required: false,
      options: { options: VILLAGE_ENRICH_MODE_OPTIONS },
    }),
  },
  async run(context) {
    const { linkedin_url, url, mode } = context.propsValue;
    if (!linkedin_url && !url) {
      throw new Error('Fill in exactly one of LinkedIn URL or URL.');
    }
    if (linkedin_url && url) {
      throw new Error('Fill in only one of LinkedIn URL or URL.');
    }
    const identifier: Record<string, string> = linkedin_url ? { linkedin_url } : { url: url ?? '' };
    if (mode) {
      identifier['mode'] = mode;
    }

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/people/enrich`,
      body: identifier,
    });
    return response;
  },
});
