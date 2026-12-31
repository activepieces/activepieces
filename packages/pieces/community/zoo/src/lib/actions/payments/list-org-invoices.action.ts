import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { zooList } from '../../common/zoo-list';

export const listOrgInvoicesAction = createAction({
  name: 'list_org_invoices',
  classification: 'SEARCH',
  displayName: 'List Organization Invoices',
  description: 'List all invoices for your organization',
  audience: 'both',
  aiMetadata: { description: 'List billing invoices for the organization, with optional limit and offset paging. Use for org-level invoices; the per-user equivalent is the list user invoices action. Read-only and idempotent.', idempotent: true },
  auth: zooAuth,
  // category: 'Payments',
  propertyGroups: [{ key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['limit', 'offset'] }],
  props: {
    limit: Property.Number({
      displayName: 'Max Results',
      required: false,
      description: 'Returns one page at most. Empty uses Zoo\'s default.',
      width: 'half',
    }),
    offset: Property.Number({
      displayName: 'Skip',
      required: false,
      description: 'How many to pass over before the first result.',
      width: 'half',
    }),
  },
  async run({ auth, propsValue }) {
    return zooList.list({
      token: auth.secret_text,
      path: '/org/payment/invoices',
      limit: propsValue.limit,
      offset: propsValue.offset,
    });
  },
});
