import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from '../common/client';
import { dmarcReportProps } from '../common/props';
import { dmarcReportRows } from '../common/rows';

export const addDomainAction = createAction({
  auth: dmarcReportAuth,
  name: 'add_domain',
  displayName: 'Add Domain',
  description: 'Add a domain to an account so DMARC Report starts collecting its reports',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Adds one domain to an account and sets which reports it receives. Reports only arrive after the DMARC DNS record of the domain points to DMARC Report. Each call adds a domain, so a retry for the same address is refused or duplicates it.',
    idempotent: false,
  },
  props: {
    accountId: dmarcReportProps.account({ description: 'The account that gets the domain.' }),
    address: Property.ShortText({
      displayName: 'Domain Name',
      description: 'The domain without https:// or a path, for example example.com.',
      required: true,
    }),
    ruaReport: Property.Checkbox({
      displayName: 'Receive Aggregate Reports',
      description: 'Collect the daily aggregate (RUA) reports mail providers send for this domain.',
      required: true,
      defaultValue: true,
    }),
    rufReport: Property.Checkbox({
      displayName: 'Receive Failure Reports',
      description: 'Collect the failure (RUF, forensic) reports about single messages that failed DMARC.',
      required: true,
      defaultValue: true,
    }),
    mtaStsReport: Property.Checkbox({
      displayName: 'Receive MTA-STS Reports',
      description: 'Collect the TLS reports mail providers send for this domain.',
      required: false,
      advanced: true,
    }),
    parkedDomain: Property.Checkbox({
      displayName: 'Parked Domain',
      description: 'Turn on for a domain that sends no email. Parked domains have a limited message volume and need parked domain quota in your subscription.',
      required: false,
      advanced: true,
    }),
  },
  async run({ auth, propsValue }) {
    const address = dmarcReportApi.text(propsValue.address);
    if (address === undefined) {
      throw new Error('Domain Name is required.');
    }
    const body = await dmarcReportApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: `${dmarcReportApi.accountPath(propsValue)}/domains.json`,
      body: {
        domain: {
          address,
          rua_report: propsValue.ruaReport,
          ruf_report: propsValue.rufReport,
          ...(typeof propsValue.mtaStsReport === 'boolean' ? { mta_sts_report: propsValue.mtaStsReport } : {}),
          ...(typeof propsValue.parkedDomain === 'boolean' ? { parked_domain: propsValue.parkedDomain } : {}),
        },
      },
    });
    const domain = dmarcReportApi.isRecord(body) ? body : {};
    return {
      ...dmarcReportRows.domain(domain),
      ...dmarcReportRows.pick({ item: domain, keys: ['parked_domain_credits', 'parked_domain_status'] }),
    };
  },
});
