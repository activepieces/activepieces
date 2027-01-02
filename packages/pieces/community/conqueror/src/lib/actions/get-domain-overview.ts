import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon } from '../common';

export const getDomainOverviewAction = createAction({
  auth: conquerorAuth,
  name: 'get_domain_overview',
  classification: 'READ',
  displayName: 'Get Domain Overview',
  description:
    "Gets a domain's estimated organic traffic, organic keywords, backlinks and referring domains.",
  audience: 'both',
  aiMetadata: {
    description:
      "Returns a domain's aggregate organic footprint: estimated organic traffic, organic keyword count, backlinks and referring domains. Use it first for domain research; for the keyword-by-keyword list, use Get Ranked Keywords. Paid lookup billed to the workspace (cached for 12 hours per domain); a retry is safe.",
    idempotent: true,
  },
  props: {
    project: conquerorCommon.projectDropdown,
    domain: Property.ShortText({
      displayName: 'Domain',
      description: 'Domain to analyze, e.g. "example.com".',
      required: true,
    }),
    includeSubdomains: Property.Checkbox({
      displayName: 'Include Subdomains',
      description: "Include the domain's subdomains in its metrics.",
      required: false,
      defaultValue: false,
    }),
    locationCode: conquerorCommon.locationCode,
    languageCode: conquerorCommon.languageCode,
  },
  async run(context) {
    const { project, domain, includeSubdomains, locationCode, languageCode } =
      context.propsValue;
    const response = await conquerorCommon.apiCall<Record<string, unknown>>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: conquerorCommon.projectPath({
        projectId: project,
        suffix: '/domain/overview',
      }),
      body: conquerorCommon.compact({
        domain,
        includeSubdomains,
        locationCode,
        languageCode,
      }),
    });
    return conquerorCommon.flattenRow(response);
  },
});
