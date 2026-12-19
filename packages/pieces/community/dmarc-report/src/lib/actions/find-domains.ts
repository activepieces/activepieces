import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from '../common/client';
import { dmarcReportProps } from '../common/props';
import { dmarcReportRows } from '../common/rows';

export const findDomainsAction = createAction({
  auth: dmarcReportAuth,
  name: 'find_domains',
  displayName: 'Find Domains',
  description: 'List your domains with their DMARC, SPF and MTA-STS status',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists the domains of one account, or of every account the API token can reach when no account is given. Each row has the account, the domain ID, address, DMARC status, DMARC policy, DMARC and SPF records. A domain that is in two accounts is listed once for each. Use Get Domain for the parsed DMARC record of one domain.',
    idempotent: true,
  },
  props: {
    accountId: dmarcReportProps.optionalAccount({ description: 'Leave empty for the domains of every account the API token can reach.' }),
  },
  async run({ auth, propsValue }) {
    const chosen = dmarcReportApi.text(propsValue.accountId);
    const reachable = await dmarcReportApi.accounts({ apiKey: auth.secret_text });
    const matching = chosen === undefined ? reachable : reachable.filter((account) => [account['id'], account['slug']].some((key) => dmarcReportApi.text(key) === chosen));
    const accounts = chosen !== undefined && matching.length === 0 ? [{ id: chosen }] : matching;
    const rows: Record<string, unknown>[] = [];
    for (const account of accounts) {
      const body = await dmarcReportApi.call({
        apiKey: auth.secret_text,
        method: HttpMethod.GET,
        path: `${dmarcReportApi.accountPath({ accountId: account['id'] })}/domains.json`,
      });
      rows.push(
        ...dmarcReportApi.records(dmarcReportApi.isRecord(body) ? body['domains'] : undefined).map((domain) => ({
          account_id: account['id'] ?? null,
          account_name: dmarcReportApi.text(account['title']) ?? null,
          ...dmarcReportRows.domain(domain),
        }))
      );
    }
    return rows;
  },
});
