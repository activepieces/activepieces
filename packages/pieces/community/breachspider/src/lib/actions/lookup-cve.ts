import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { breachspiderAuth } from '../auth';
import { breachspiderOutputSchemas } from '../common/output-schemas';
import { apiKeyOf, breachspiderRequest, requireText } from '../common/client';

const CVE_ID = /^CVE-\d{4}-\d{4,}$/;

export const lookupCveAction = createAction({
  auth: breachspiderAuth,
  name: 'lookup_cve',
  displayName: 'Look Up CVE',
  description:
    'Get one CVE with its scores, known-exploited status, affected vendors and products, and references.',
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns one CVE record by id (CVE-YYYY-NNNN): description, CVSS and EPSS scoring, CISA KEV status, exploit maturity, affected vendors and products, patch status and references.',
    idempotent: true,
  },
  outputSchema: breachspiderOutputSchemas.cve,
  props: {
    cve_id: Property.ShortText({
      displayName: 'CVE ID',
      required: true,
      description: 'For example `CVE-2024-9137`.',
    }),
  },
  async run({ auth, propsValue }) {
    const cveId = requireText({
      value: propsValue.cve_id,
      label: 'CVE ID',
    }).toUpperCase();
    if (!CVE_ID.test(cveId)) {
      throw new Error(
        `"${cveId.slice(0, 40)}" is not a CVE id. Use the form CVE-2024-9137.`
      );
    }
    return breachspiderRequest<Record<string, unknown>>({
      apiKey: apiKeyOf(auth),
      method: HttpMethod.GET,
      path: `/v1/cves/${cveId}`,
      operation: 'CVE lookup',
    });
  },
});
