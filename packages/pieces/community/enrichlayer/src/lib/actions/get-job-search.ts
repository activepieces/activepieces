import { OutputSchema, createAction, Property } from '@activepieces/pieces-framework';
import { enrichlayerAuth } from '../auth';
import { enrichlayerApiCall } from '../common/client';
import { ENDPOINTS } from '../common/constants';

const outputSchema: OutputSchema = {
  "fields": [
    {
      "key": "job",
      "label": "Jobs",
      "labelKey": "job_title",
      "listItems": [
        {
          "key": "company",
          "label": "Company"
        },
        {
          "key": "company_url",
          "label": "Company Profile URL",
          "format": "url"
        },
        {
          "key": "job_title",
          "label": "Job Title"
        },
        {
          "key": "job_url",
          "label": "Job URL",
          "format": "url"
        },
        {
          "key": "list_date",
          "label": "Listed On",
          "format": "date"
        },
        {
          "key": "location",
          "label": "Location"
        }
      ]
    },
    {
      "key": "next_page_no",
      "label": "Next Page Number",
      "format": "number"
    },
    {
      "key": "next_page_api_url",
      "label": "Next Page API URL",
      "format": "url"
    },
    {
      "key": "previous_page_no",
      "label": "Previous Page Number",
      "format": "number"
    },
    {
      "key": "previous_page_api_url",
      "label": "Previous Page API URL",
      "format": "url"
    }
  ]
};

export const getJobSearch = createAction({
  name: 'get_job_search',
  auth: enrichlayerAuth,
  displayName: 'Search Company Jobs',
  description:
    'List jobs posted by a company with optional filters (2 credits)',
  audience: 'both',
  classification: 'SEARCH',
  outputSchema,
  aiMetadata: {
    description:
      'List job postings from a company, filterable by keyword, job type, experience level, recency, and work flexibility. Read-only and safe to retry. Use when you need the actual job listings; to get only the matching count without the listings use Get Job Count. Requires the company search_id obtained from a company profile lookup.',
    idempotent: true,
  },
  props: {
    search_id: Property.ShortText({
      displayName: 'Company Search ID',
      description:
        'The search_id of the company (from Company Profile API)',
      required: false,
    }),
    keyword: Property.ShortText({
      displayName: 'Keyword',
      description: 'Keyword to search for (e.g., engineer)',
      required: false,
    }),
    job_type: Property.StaticDropdown({
      displayName: 'Job Type',
      description: 'Filter by job type',
      required: false,
      options: {
        options: [
          { label: 'Anything (default)', value: 'anything' },
          { label: 'Full-time', value: 'full-time' },
          { label: 'Part-time', value: 'part-time' },
          { label: 'Contract', value: 'contract' },
          { label: 'Internship', value: 'internship' },
          { label: 'Temporary', value: 'temporary' },
          { label: 'Volunteer', value: 'volunteer' },
        ],
      },
    }),
    experience_level: Property.StaticDropdown({
      displayName: 'Experience Level',
      description: 'Filter by experience level',
      required: false,
      options: {
        options: [
          { label: 'Anything (default)', value: 'anything' },
          { label: 'Internship', value: 'internship' },
          { label: 'Entry Level', value: 'entry_level' },
          { label: 'Associate', value: 'associate' },
          { label: 'Mid-Senior Level', value: 'mid_senior_level' },
          { label: 'Director', value: 'director' },
        ],
      },
    }),
    when: Property.StaticDropdown({
      displayName: 'When Posted',
      description: 'Filter by when the job was posted',
      required: false,
      options: {
        options: [
          { label: 'Anytime (default)', value: 'anytime' },
          { label: 'Yesterday', value: 'yesterday' },
          { label: 'Past Week', value: 'past-week' },
          { label: 'Past Month', value: 'past-month' },
        ],
      },
    }),
    flexibility: Property.StaticDropdown({
      displayName: 'Flexibility',
      description: 'Filter by work flexibility',
      required: false,
      options: {
        options: [
          { label: 'Anything (default)', value: 'anything' },
          { label: 'Remote', value: 'remote' },
          { label: 'On-site', value: 'on-site' },
          { label: 'Hybrid', value: 'hybrid' },
        ],
      },
    }),
    geo_id: Property.ShortText({
      displayName: 'Geo ID',
      description:
        'Geographic location ID (e.g., 92000000 for worldwide)',
      required: false,
    }),
  },
  async run(context) {
    return await enrichlayerApiCall({
      apiKey: context.auth.secret_text,
      path: ENDPOINTS.JOB_SEARCH,
      queryParams: {
        search_id: context.propsValue.search_id,
        keyword: context.propsValue.keyword,
        job_type: context.propsValue.job_type,
        experience_level: context.propsValue.experience_level,
        when: context.propsValue.when,
        flexibility: context.propsValue.flexibility,
        geo_id: context.propsValue.geo_id,
      },
    });
  },
});
