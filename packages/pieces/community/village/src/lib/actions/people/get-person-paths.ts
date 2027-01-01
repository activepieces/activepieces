import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const getPersonPaths = createAction({
  auth: villageAuth,
  name: 'get_person_paths',
  classification: 'READ',
  displayName: 'Get Person Paths',
  description:
    'Find introduction paths to a person through your network, with strength scores (higher is warmer).',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only lookup of warm-introduction paths to one person via your network, identified by their LinkedIn URL (or a generic url to auto-detect; supply exactly one). Costs 2 credits when paths are found (free if this person was opened in the last 30 days). Read-only.',
    idempotent: true,
  },
  outputSchema: villageSchemas.getPersonPaths,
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

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/people/paths`,
      body: identifier,
    });
    return response;
  },
});
