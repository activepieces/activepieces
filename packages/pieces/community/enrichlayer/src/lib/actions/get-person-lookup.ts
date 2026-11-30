import { OutputSchema, createAction, Property } from '@activepieces/pieces-framework';
import { enrichlayerAuth } from '../auth';
import { enrichlayerApiCall, requireAtLeastOne } from '../common/client';
import { ENDPOINTS } from '../common/constants';

const outputSchema: OutputSchema = {
  "fields": [
    {
      "key": "url",
      "label": "Profile URL",
      "format": "url"
    },
    {
      "key": "name_similarity_score",
      "label": "Name Similarity Score",
      "format": "number"
    },
    {
      "key": "company_similarity_score",
      "label": "Company Similarity Score",
      "format": "number"
    },
    {
      "key": "title_similarity_score",
      "label": "Title Similarity Score",
      "format": "number"
    },
    {
      "key": "location_similarity_score",
      "label": "Location Similarity Score",
      "format": "number"
    },
    {
      "key": "last_updated",
      "label": "Last Updated",
      "format": "datetime"
    },
    {
      "key": "profile",
      "label": "Profile"
    }
  ]
};

export const getPersonLookup = createAction({
  name: 'get_person_lookup',
  auth: enrichlayerAuth,
  displayName: 'Look Up Person',
  description:
    'Look up a person by name and company information (2 credits)',
  audience: 'both',
  classification: 'SEARCH',
  outputSchema,
  aiMetadata: {
    description:
      "Resolve a single person's professional-network profile from their first name plus a company name or domain (both required), optionally refined by last name, title, or location. Read-only and safe to retry. Use this as the entry point when you have a name and employer but no profile URL; once you have the URL use Get Person Profile to enrich. Similarity checks consume credits even when no match is found.",
    idempotent: true,
  },
  props: {
    first_name: Property.ShortText({
      displayName: 'First Name',
      description: 'First name of the person (e.g., Bill)',
      required: true,
    }),
    company_domain: Property.ShortText({
      displayName: 'Company Name or Domain',
      description:
        'Company name or domain (e.g., gatesfoundation.org)',
      required: true,
    }),
    last_name: Property.ShortText({
      displayName: 'Last Name',
      description: 'Last name of the person (e.g., Gates)',
      required: false,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      description:
        'Title the person holds at their current job (e.g., Co-chair)',
      required: false,
    }),
    location: Property.ShortText({
      displayName: 'Location',
      description: 'Country, city, or state name (e.g., Seattle)',
      required: false,
    }),
    enrich_profile: Property.StaticDropdown({
      displayName: 'Enrich Profile',
      description:
        'Enrich the result with cached profile data (+1 credit)',
      required: false,
      options: {
        options: [
          { label: 'Skip (default)', value: 'skip' },
          { label: 'Enrich (+1 credit)', value: 'enrich' },
        ],
      },
    }),
    similarity_checks: Property.StaticDropdown({
      displayName: 'Similarity Checks',
      description:
        'Perform similarity checks to eliminate false positives. Credits are deducted even if null is returned.',
      required: false,
      options: {
        options: [
          { label: 'Include (default)', value: 'include' },
          { label: 'Skip (no credits if no result)', value: 'skip' },
        ],
      },
    }),
  },
  async run(context) {
    requireAtLeastOne({
      values: [context.propsValue.first_name],
      message: 'First Name is required.',
    });
    requireAtLeastOne({
      values: [context.propsValue.company_domain],
      message: 'Company Name or Domain is required.',
    });
    return await enrichlayerApiCall({
      apiKey: context.auth.secret_text,
      path: ENDPOINTS.PERSON_LOOKUP,
      queryParams: {
        first_name: context.propsValue.first_name,
        company_domain: context.propsValue.company_domain,
        last_name: context.propsValue.last_name,
        title: context.propsValue.title,
        location: context.propsValue.location,
        enrich_profile: context.propsValue.enrich_profile,
        similarity_checks: context.propsValue.similarity_checks,
      },
    });
  },
});
