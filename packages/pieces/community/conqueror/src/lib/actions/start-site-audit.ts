import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon } from '../common';

export const startSiteAuditAction = createAction({
  auth: conquerorAuth,
  name: 'start_site_audit',
  classification: 'WRITE',
  displayName: 'Start Site Audit',
  description:
    'Starts crawling a site for SEO issues. The audit runs in the background.',
  audience: 'both',
  aiMetadata: {
    description:
      'Starts a background crawl of a site that checks every page for SEO issues and returns the new audit id right away. Follow up with Get Site Audit Status until it completes, then Get Site Audit Issues. Only one audit can run per account at a time, and each call starts a new billed audit, so do not retry blindly.',
    idempotent: false,
  },
  props: {
    project: conquerorCommon.projectDropdown,
    url: Property.ShortText({
      displayName: 'URL',
      description: 'Page to start crawling from, e.g. "https://example.com".',
      required: true,
    }),
    maxPages: Property.Number({
      displayName: 'Max Pages',
      description: 'How many pages to crawl at most, from 10 to 10000.',
      required: false,
      defaultValue: 50,
      min: 10,
      max: 10000,
    }),
    runLighthouse: Property.Checkbox({
      displayName: 'Run Lighthouse',
      description: 'Run Lighthouse on up to 10 representative pages.',
      required: false,
      defaultValue: true,
    }),
  },
  async run(context) {
    const { project, url, maxPages, runLighthouse } = context.propsValue;
    const response = await conquerorCommon.apiCall<Record<string, unknown>>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: conquerorCommon.projectPath({
        projectId: project,
        suffix: '/audits',
      }),
      body: conquerorCommon.compact({ url, maxPages, runLighthouse }),
    });
    return conquerorCommon.flattenRow(response);
  },
});
