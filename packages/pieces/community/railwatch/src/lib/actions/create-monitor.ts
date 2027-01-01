import { Property, createAction } from '@activepieces/pieces-framework';
import { railwatchAuth } from '../common/auth';
import {
  DEFAULT_VERTICAL_SLUG,
  buildWellfoundQuery,
  createFreeMonitor,
} from '../common/client';
import { verticalDropdownProp } from '../common/props';

export const createMonitorAction = createAction({
  auth: railwatchAuth,
  name: 'create_monitor',
  classification: 'WRITE',
  displayName: 'Create Monitor',
  description:
    'Create a RailWatch monitor for Wellfound startup jobs (structured locations, keywords, remote, job type and salary filters) or another RailWatch vertical with a raw query.',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a RailWatch monitor that watches Wellfound startup job searches (or another RailWatch vertical with a raw query) and returns its watch ID, vertical, query, interval, channel, plan and shared subscriber count. Each call creates a new monitor, so retries duplicate.',
    idempotent: false,
  },
  props: {
    vertical: verticalDropdownProp(false),
    locations: Property.ShortText({
      displayName: 'Wellfound Locations',
      description:
        'Comma-separated Wellfound locations up to 20, for example "Berlin, London, New York". Required for wellfound-jobs-saas unless Raw Query or Wellfound URL is provided.',
      required: false,
    }),
    keywords: Property.ShortText({
      displayName: 'Role Keywords',
      description:
        'Optional comma-separated role keywords up to 20, for example "software engineer, data scientist" (OR match).',
      required: false,
    }),
    remoteOnly: Property.Checkbox({
      displayName: 'Remote Only',
      description: 'Only watch remote Wellfound roles. Defaults to false.',
      required: false,
      defaultValue: false,
    }),
    jobTypes: Property.ShortText({
      displayName: 'Job Types',
      description:
        'Optional comma-separated job types: full-time, part-time, contract, internship.',
      required: false,
    }),
    minimumSalary: Property.Number({
      displayName: 'Minimum Salary',
      description:
        'Optional minimum published salary in the posting currency (0 to 10000000). Defaults to 0, no minimum.',
      required: false,
      defaultValue: 0,
    }),
    includeJobsWithoutSalary: Property.Checkbox({
      displayName: 'Include Jobs Without Salary',
      description:
        'Include postings that publish no salary range. Defaults to true; uncheck to watch salary-only postings.',
      required: false,
      defaultValue: true,
    }),
    maxResultsPerLocation: Property.Number({
      displayName: 'Max Results Per Location',
      description: 'Jobs saved per location per check (1 to 100). Defaults to 25.',
      required: false,
      defaultValue: 25,
    }),
    maxPagesPerLocation: Property.Number({
      displayName: 'Max Pages Per Location',
      description: 'Wellfound result pages fetched per location (1 to 50). Defaults to 10.',
      required: false,
      defaultValue: 10,
    }),
    query: Property.ShortText({
      displayName: 'Raw Query or Wellfound URL',
      description:
        'Optional raw RailWatch query or Wellfound location URL such as "https://wellfound.com/location/berlin". When set it overrides the structured Wellfound fields and works for other RailWatch verticals.',
      required: false,
    }),
    name: Property.ShortText({
      displayName: 'Monitor Name',
      description: 'Optional display name for the monitor.',
      required: false,
    }),
  },
  async run(context) {
    const vertical = context.propsValue.vertical || DEFAULT_VERTICAL_SLUG;
    const rawQuery = String(context.propsValue.query || '').trim();
    let query = rawQuery;
    if (!query) {
      if (vertical !== DEFAULT_VERTICAL_SLUG) {
        throw new Error(`Raw Query is required for RailWatch vertical "${vertical}".`);
      }
      query = buildWellfoundQuery({
        locations: context.propsValue.locations,
        keywords: context.propsValue.keywords,
        remoteOnly: Boolean(context.propsValue.remoteOnly),
        jobTypes: context.propsValue.jobTypes,
        minimumSalary: context.propsValue.minimumSalary ?? 0,
        includeJobsWithoutSalary: context.propsValue.includeJobsWithoutSalary !== false,
        maxResultsPerLocation: context.propsValue.maxResultsPerLocation,
        maxPagesPerLocation: context.propsValue.maxPagesPerLocation,
      });
    }
    return createFreeMonitor(context.auth.access_token, {
      vertical,
      query,
      name: context.propsValue.name,
    });
  },
});
