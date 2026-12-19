import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon } from '../common';

export const getBacklinksOverviewAction = createAction({
  auth: conquerorAuth,
  name: 'get_backlinks_overview',
  classification: 'READ',
  displayName: 'Get Backlinks Overview',
  description:
    'Gets total backlinks, referring domains and the top referring domains for a domain or page.',
  audience: 'both',
  aiMetadata: {
    description:
      "Returns a backlink profile summary for a domain or a single URL: total backlinks, referring domains, referring pages, rank and the top referring domains. Use it to gauge a site's link authority or compare it with competitors. Paid lookup billed to the workspace; nothing is saved, so a retry is safe but billed again.",
    idempotent: true,
  },
  props: {
    project: conquerorCommon.projectDropdown,
    target: Property.ShortText({
      displayName: 'Target',
      description:
        'Domain or URL to analyze, e.g. "example.com" or "https://example.com/blog".',
      required: true,
    }),
    scope: Property.StaticDropdown({
      displayName: 'Scope',
      description:
        'Domain analyzes the whole domain; Page analyzes just the given URL.',
      required: false,
      defaultValue: 'domain',
      options: {
        options: [
          { label: 'Domain', value: 'domain' },
          { label: 'Page', value: 'page' },
        ],
      },
    }),
    hideSpam: Property.Checkbox({
      displayName: 'Hide Spam',
      description: 'Filter out spammy referring domains.',
      required: false,
      defaultValue: true,
    }),
    outputFormat: Property.StaticDropdown({
      displayName: 'Output Format',
      description:
        'Simplified returns one flat summary with the top referring domains. Raw returns the full API response.',
      required: false,
      defaultValue: 'rows',
      options: {
        options: [
          { label: 'Simplified Summary (recommended)', value: 'rows' },
          { label: 'Raw API Response', value: 'raw' },
        ],
      },
    }),
  },
  async run(context) {
    const { project, target, scope, hideSpam, outputFormat } =
      context.propsValue;
    const response = await conquerorCommon.apiCall<{
      overview: unknown;
      referringDomains: unknown;
    }>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: conquerorCommon.projectPath({
        projectId: project,
        suffix: '/backlinks/overview',
      }),
      body: conquerorCommon.compact({ target, scope, hideSpam }),
    });
    if (outputFormat === 'raw') {
      return response;
    }
    const overview = conquerorCommon.isRecord(response.overview)
      ? response.overview['overview']
      : undefined;
    const summary =
      conquerorCommon.isRecord(overview) &&
      conquerorCommon.isRecord(overview['summary'])
        ? overview['summary']
        : {};
    const referringDomains = conquerorCommon.isRecord(response.referringDomains)
      ? conquerorCommon.asRecords(response.referringDomains['rows'])
      : [];
    return {
      target,
      scope: scope ?? 'domain',
      ...conquerorCommon.flattenRow(summary),
      top_referring_domains: referringDomains
        .map((row) => row['domain'])
        .filter((domain) => typeof domain === 'string')
        .slice(0, 20)
        .join(', '),
    };
  },
});
