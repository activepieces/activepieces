import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { leadboxerAuth } from '../auth';
import { leadboxerApi } from '../common/client';

export const findPeopleByPersonaAction = createAction({
  auth: leadboxerAuth,
  name: 'find_people_by_persona',
  displayName: 'Find People by Persona',
  description: 'Find people at a company by job title. Costs 10 credits when someone is found.',
  classification: 'SEARCH',
  audience: 'both',
  aiMetadata: {
    description:
      'Find the people at a company (by domain) whose current job title matches one of the given titles, with name, title, headline, location, LinkedIn URL and whether a work email is available. Returns found=false when no one matches, which costs nothing. Read-only; costs 10 LeadBoxer credits per lookup that finds someone.',
    idempotent: true,
  },
  props: {
    domain: Property.ShortText({
      displayName: 'Company Domain',
      description: 'Company website domain, without https:// or www.',
      placeholder: 'leadboxer.com',
      required: true,
    }),
    jobTitles: Property.Array({
      displayName: 'Job Titles',
      description: 'People with these or closely related current titles match, e.g. CEO or Head of Marketing.',
      required: true,
    }),
    yearsOfExperience: Property.StaticMultiSelectDropdown({
      displayName: 'Years of Experience',
      description: 'Optional filter on years of experience.',
      required: false,
      options: {
        options: [
          { label: '0-1 years', value: '0_1' },
          { label: '1-2 years', value: '1_2' },
          { label: '3-5 years', value: '3_5' },
          { label: '6-10 years', value: '6_10' },
          { label: '10 or more years', value: '10' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of people to return (1-25).',
      required: false,
      defaultValue: 10,
    }),
  },
  async run({ auth, propsValue }) {
    return leadboxerApi.lookup<Record<string, unknown>>({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/persona-lookup',
      body: {
        domain: propsValue.domain.trim(),
        jobTitles: propsValue.jobTitles.map((title) => String(title)),
        yearsOfExperience: propsValue.yearsOfExperience,
        limit: propsValue.limit,
      },
    });
  },
});
