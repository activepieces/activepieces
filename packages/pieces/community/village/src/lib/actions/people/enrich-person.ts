import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { villageAuth, VILLAGE_API_BASE_URL } from '../../common/auth';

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
      "Read-only profile lookup for one person you can already identify by their LinkedIn URL (or a generic url to auto-detect; supply exactly one). Use when you have the URL and want their profile attributes; to find candidates by criteria use Search People, and to get someone's email use Enrich Person Email (Bulk). Pure query, safe to retry.",
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'person',
      display: 'section',
      label: 'Person',
      icon: 'user',
      props: ['info', 'linkedin_url', 'url'],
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
  },
  async run(context) {
    const { linkedin_url, url } = context.propsValue;
    if (!linkedin_url && !url) {
      throw new Error('Fill in exactly one of LinkedIn URL or URL.');
    }
    if (linkedin_url && url) {
      throw new Error('Fill in only one of LinkedIn URL or URL.');
    }
    const identifier = linkedin_url ? { linkedin_url } : { url };

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${VILLAGE_API_BASE_URL}/v2/people/enrich`,
      headers: { Authorization: `Bearer ${context.auth.secret_text}` },
      body: identifier,
    });
    return response.body;
  },
});
