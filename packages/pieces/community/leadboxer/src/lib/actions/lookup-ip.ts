import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { leadboxerAuth } from '../auth';
import { leadboxerApi } from '../common/client';

export const lookupIpAction = createAction({
  auth: leadboxerAuth,
  name: 'lookup_ip',
  displayName: 'Lookup IP Address',
  description: 'Identify the company behind an IP address. Costs 20 credits per request.',
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description:
      'Identify the company behind an IPv4 or IPv6 address: organization name, domain, ISP, usage type (business, ISP, hosting) and location. Use for website, product or API visitor IPs. Returns found=false when nothing is known about the IP. Read-only; costs 20 LeadBoxer credits per request.',
    idempotent: true,
  },
  props: {
    ip: Property.ShortText({
      displayName: 'IP Address',
      description: 'The IPv4 or IPv6 address to look up.',
      placeholder: '193.8.9.0',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    return leadboxerApi.lookup<Record<string, unknown>>({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: '/ip-lookup',
      query: { ip: propsValue.ip.trim() },
    });
  },
});
