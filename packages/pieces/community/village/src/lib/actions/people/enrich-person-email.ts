import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const enrichPersonEmail = createAction({
  auth: villageAuth,
  name: 'enrich_person_email',
  classification: 'READ',
  displayName: 'Enrich Person Email',
  description:
    "Find a person's email address from their LinkedIn URL or any link to them.",
  audience: 'both',
  aiMetadata: {
    description:
      'Look up a single person\'s email address from exactly one identifier — either a LinkedIn URL or a generic URL (provide one, not both). Costs 1 credit per email found (nothing when none is found). Read-only. Use for email discovery specifically; use Enrich Person for profile data.',
    idempotent: true,
  },
  outputSchema: villageSchemas.enrichPersonEmail,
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
      path: `/v2/people/enrich/emails`,
      body: identifier,
    });
    return response;
  },
});
