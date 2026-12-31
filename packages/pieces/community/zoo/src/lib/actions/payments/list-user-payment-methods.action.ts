import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { zooList } from '../../common/zoo-list';

export const listUserPaymentMethodsAction = createAction({
  name: 'list_user_payment_methods',
  classification: 'SEARCH',
  displayName: 'List User Payment Methods',
  description: 'List all payment methods for your user account',
  audience: 'both',
  aiMetadata: { description: 'List the saved payment methods on the authenticated user account, with optional limit/offset paging. Use this to enumerate or look up a payment method ID; for a single stored billing record use Get User Payment Info. Read-only and safe to repeat.', idempotent: true },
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
      path: '/user/payment/methods',
      limit: propsValue.limit,
      offset: propsValue.offset,
    });
  },
});
