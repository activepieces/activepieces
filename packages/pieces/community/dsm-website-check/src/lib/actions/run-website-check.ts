import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import {
  dsmWebsiteCheckAuth,
  resolveDsmEndpoint,
} from '../common/auth';

export const runWebsiteCheck = createAction({
  auth: dsmWebsiteCheckAuth,
  name: 'run_website_check',
  displayName: 'Run Website, SEO & BFSG Audit',
  description:
    'Audits a public website for SEO, AI crawler access, HTTPS/TLS security, German GDPR signals, 9 automated BFSG/WCAG accessibility criteria, and SPF/DMARC/DKIM e-mail security.',
  props: {
    url: Property.ShortText({
      displayName: 'Website URL',
      description:
        'Public website URL or domain to audit (http/https only), e.g. https://example.de',
      required: true,
    }),
    checks: Property.StaticMultiSelectDropdown({
      displayName: 'Checks to Run',
      description: 'Select one or more audit modules to execute.',
      required: false,
      defaultValue: ['digitalcheck', 'bfsg', 'mail'],
      options: {
        options: [
          {
            label: 'Digitalcheck (SEO, AI Crawlers, Tech Security & GDPR)',
            value: 'digitalcheck',
          },
          {
            label: 'BFSG / WCAG Accessibility Pre-Check (9 Criteria)',
            value: 'bfsg',
          },
          {
            label: 'E-Mail Security (MX, SPF, DMARC, DKIM, MTA-STS, BIMI)',
            value: 'mail',
          },
        ],
      },
    }),
  },
  async run(context) {
    const authProps = context.auth?.props;
    const endpoint = resolveDsmEndpoint(authProps);
    const url = context.propsValue.url.trim();
    const checks =
      context.propsValue.checks && context.propsValue.checks.length > 0
        ? context.propsValue.checks
        : ['digitalcheck', 'bfsg', 'mail'];

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (authProps?.apiKey && authProps.apiKey.trim()) {
      headers['Authorization'] = `Bearer ${authProps.apiKey.trim()}`;
    }

    const response = await httpClient.sendRequest<Record<string, unknown>>({
      method: HttpMethod.POST,
      url: endpoint,
      headers,
      body: {
        url,
        checks,
      },
    });

    return response.body;
  },
});
