import { OutputSchema, createAction, Property } from '@activepieces/pieces-framework';
import { enrichlayerAuth } from '../auth';
import { enrichlayerApiCall } from '../common/client';
import { ENDPOINTS } from '../common/constants';

const outputSchema: OutputSchema = {
  "fields": [
    {
      "key": "linkedin_internal_id",
      "label": "Internal ID"
    },
    {
      "key": "title",
      "label": "Title"
    },
    {
      "key": "company",
      "label": "Company",
      "children": [
        {
          "key": "name",
          "label": "Name"
        },
        {
          "key": "url",
          "label": "Profile URL",
          "format": "url"
        },
        {
          "key": "logo",
          "label": "Logo",
          "format": "image"
        }
      ]
    },
    {
      "key": "location",
      "label": "Location",
      "children": [
        {
          "key": "country",
          "label": "Country"
        },
        {
          "key": "region",
          "label": "Region"
        },
        {
          "key": "city",
          "label": "City"
        },
        {
          "key": "postal_code",
          "label": "Postal Code"
        },
        {
          "key": "street",
          "label": "Street"
        },
        {
          "key": "latitude",
          "label": "Latitude",
          "format": "number"
        },
        {
          "key": "longitude",
          "label": "Longitude",
          "format": "number"
        }
      ]
    },
    {
      "key": "job_description",
      "label": "Job Description"
    },
    {
      "key": "employment_type",
      "label": "Employment Type"
    },
    {
      "key": "seniority_level",
      "label": "Seniority Level"
    },
    {
      "key": "job_functions",
      "label": "Job Functions"
    },
    {
      "key": "industry",
      "label": "Industries"
    },
    {
      "key": "apply_url",
      "label": "Apply URL",
      "format": "url"
    },
    {
      "key": "total_applicants",
      "label": "Total Applicants",
      "format": "number"
    }
  ]
};

export const getJobProfile = createAction({
  name: 'get_job_profile',
  auth: enrichlayerAuth,
  displayName: 'Get Job Profile',
  description:
    'Get structured data of a job posting (2 credits)',
  audience: 'both',
  classification: 'READ',
  outputSchema,
  aiMetadata: {
    description:
      'Retrieve full structured data for a single job posting from its professional-network job URL. Read-only and safe to retry. Use when you have a specific job URL; to discover job postings for a company use Search Company Jobs first.',
    idempotent: true,
  },
  props: {
    url: Property.ShortText({
      displayName: 'Job URL',
      description:
        'Professional network job URL (e.g., https://www.linkedin.com/jobs/view/4222036951/)',
      required: true,
    }),
  },
  async run(context) {
    return await enrichlayerApiCall({
      apiKey: context.auth.secret_text,
      path: ENDPOINTS.JOB_PROFILE,
      queryParams: {
        url: context.propsValue.url,
      },
    });
  },
});
