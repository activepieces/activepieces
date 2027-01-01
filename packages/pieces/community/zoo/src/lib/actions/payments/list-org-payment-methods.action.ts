import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { zooList } from '../../common/zoo-list';

export const listOrgPaymentMethodsAction = createAction({
  name: 'list_org_payment_methods',
  classification: 'SEARCH',
  displayName: 'List Organization Payment Methods',
  description: 'List all payment methods for your organization',
  audience: 'both',
  aiMetadata: { description: 'List the payment methods registered on the organization, with optional limit and offset paging. Use to enumerate the available payment methods. Read-only and idempotent.', idempotent: true },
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
      path: '/org/payment/methods',
      limit: propsValue.limit,
      offset: propsValue.offset,
    });
  },
});
