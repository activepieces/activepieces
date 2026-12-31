import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const companiesRefresh = createAction({
  auth: villageAuth,
  name: 'companies_refresh',
  classification: 'WRITE',
  displayName: 'Refresh Companies',
  description:
    'Refresh or import companies from LinkedIn URLs or domains, or check the status of earlier refresh jobs.',
  audience: 'both',
  aiMetadata: {
    description:
      'Trigger a re-fetch or first-time import of companies from LinkedIn URLs and/or domains; it kicks off backend processing, so treat it as a non-idempotent write. Set realtime=true to wait up to ~25s for inline data, or false to get job IDs; pass those job_ids back on a later call to poll async results. To read an already-imported company without re-fetching, use Enrich Company.',
    idempotent: false,
  },
  outputSchema: villageSchemas.refreshJobs,
  propertyGroups: [
    {
      key: 'targets',
      display: 'section',
      label: 'What to Refresh',
      icon: 'tag',
      props: ['info', 'linkedin_urls', 'domains', 'job_ids'],
    },
    {
      key: 'mode',
      display: 'section',
      label: 'Mode',
      icon: 'sliders',
      props: ['realtime'],
    },
  ],
  props: {
    info: Property.MarkDown({
      value: 'Add LinkedIn URLs or domains to refresh, or job IDs to check earlier refreshes.',
      variant: MarkdownVariant.INFO,
    }),
    job_ids: Property.Array({
      displayName: 'Job IDs',
      description: 'Job IDs returned by an earlier refresh, to check their status.',
      required: false,
    }),
    linkedin_urls: Property.Array({
      displayName: 'LinkedIn URLs',
      description: 'LinkedIn company pages to refresh.',
      required: false,
    }),
    domains: Property.Array({
      displayName: 'Domains',
      description: 'Company domains to refresh.',
      required: false,
    }),
    realtime: Property.Checkbox({
      displayName: 'Realtime',
      description: 'On: wait up to 25 seconds for the data. Off: return job IDs.',
      required: true,
    }),
  },
  async run(context) {
    const { linkedin_urls, domains, realtime, job_ids } = context.propsValue;

    const linkedinUrlsArray =
      linkedin_urls && Array.isArray(linkedin_urls) ? linkedin_urls.map((value) => String(value)) : [];
    const domainsArray =
      domains && Array.isArray(domains) ? domains.map((value) => String(value)) : [];
    const jobIdsArray =
      job_ids && Array.isArray(job_ids) ? job_ids.map((value) => String(value)) : [];

    if (linkedinUrlsArray.length === 0 && domainsArray.length === 0 && jobIdsArray.length === 0) {
      throw new Error('Fill in at least one of LinkedIn URLs, Domains or Job IDs.');
    }

    const body: Record<string, unknown> = { realtime };
    if (linkedinUrlsArray.length > 0) body['linkedin_urls'] = linkedinUrlsArray;
    if (domainsArray.length > 0) body['domains'] = domainsArray;
    if (jobIdsArray.length > 0) body['job_ids'] = jobIdsArray;

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/companies/refresh`,
      body,
    });
    return response;
  },
});
