import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from '../common/client';
import { dmarcReportProps } from '../common/props';
import { dmarcReportRows } from '../common/rows';

export const getDomainAction = createAction({
  auth: dmarcReportAuth,
  name: 'get_domain',
  displayName: 'Get Domain',
  description: 'Read one domain with its DMARC policy, SPF record and hosted services',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Returns one domain: status, the published DMARC record and its parsed policy, subdomain policy, percentage and report addresses, the SPF record with its includes and DNS lookup count, and whether hosted DMARC and MTA-STS are on. Use Find Domains to list domains.',
    idempotent: true,
  },
  props: {
    accountId: dmarcReportProps.account({ description: 'The account the domain belongs to.' }),
    domainId: dmarcReportProps.domain({ description: 'The domain to read.' }),
  },
  async run({ auth, propsValue }) {
    const body = await dmarcReportApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `${dmarcReportApi.domainPath(propsValue)}.json`,
    });
    const domain = dmarcReportApi.isRecord(body) ? body : {};
    const parsed = dmarcReportApi.isRecord(domain['dmarc_record_parsed']) ? domain['dmarc_record_parsed'] : {};
    const spf = dmarcReportApi.isRecord(domain['spf_tree']) ? domain['spf_tree'] : {};
    const row = dmarcReportRows.domain(domain);
    return {
      ...row,
      dmarc_policy: parsed['policy'] ?? row['dmarc_policy'],
      dmarc_subdomain_policy: parsed['subdomain_policy'] ?? null,
      dmarc_pct: parsed['pct'] ?? null,
      dmarc_rua: parsed['rua'] ?? null,
      dmarc_ruf: parsed['ruf'] ?? null,
      dmarc_adkim: parsed['adkim'] ?? null,
      dmarc_aspf: parsed['aspf'] ?? null,
      spf_dns_queries: domain['spf_dns_queries'] ?? null,
      spf_includes: dmarcReportApi
        .records(spf['includes'])
        .flatMap((include) => dmarcReportApi.text(include['host']) ?? [])
        .join(', '),
      spf_qualifier: spf['qualifier'] ?? null,
      hosted_dmarc: domain['hosted_dmarc'] ?? null,
      hosted_mta_sts: domain['hosted_mta_sts'] ?? null,
    };
  },
});
